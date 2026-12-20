import os, time, json, logging, datetime
import boto3
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from strands import Agent
from strands.models import BedrockModel
from github_tools import ShopRepo, make_tools
from intent import safe_extract_intent, STATS as INTENT_STATS, TARGET_FILES
from textclean import strip_thinking

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("kadai.agent")

MODEL_ID = os.environ.get("MODEL_ID", "apac.amazon.nova-pro-v1:0")
REGION = os.environ.get("AWS_REGION", "ap-south-1")
REPO = os.environ["SHOP_REPO"]
SECRET_ID = os.environ["GITHUB_TOKEN_SECRET"]

app = FastAPI()
_token = None
AGENT_STATS = {"runs": 0, "model_errors": 0, "retries": 0, "retry_ok": 0, "gave_up": 0}

# NOTE: there is deliberately NO merge tool. Only the platform's Approve endpoint merges.
SYSTEM = """You edit a small shop's website for its owner. You can only use the provided tools; you have no shell.
Today is {today}. Site content lives in content/*.json (offers, products, hours, contact) and theme/colors.css.
Steps: read the relevant file first, call create_branch, write_file with the COMPLETE updated file (keep existing entries, keep the same JSON shape),
then open_change. Never invent values the owner did not give.
If a tool returns 'blocked by policy', do NOT retry another way: tell the owner plainly, in one or two short sentences, what could not be done and why.
Reply to the owner in the language they used. Do not show your reasoning."""


def get_token():
    global _token
    if _token is None:
        _token = boto3.client("secretsmanager", region_name=REGION).get_secret_value(SecretId=SECRET_ID)["SecretString"].strip()
    return _token


class ChangeReq(BaseModel):
    request: str = Field(min_length=1, max_length=1000)
    today: str = Field(default_factory=lambda: datetime.date.today().isoformat())


@app.get("/health")
def health():
    return {"ok": True}


def _is_model_error(e: Exception) -> bool:
    s = f"{type(e).__name__} {e}"
    return "ModelErrorException" in s or "invalid sequence" in s


def _usage(result):
    try:
        u = result.metrics.accumulated_usage
        return {"inputTokens": u.get("inputTokens", 0), "outputTokens": u.get("outputTokens", 0), "cycles": result.metrics.cycle_count}
    except Exception:
        return {"inputTokens": 0, "outputTokens": 0, "cycles": 0}


def run_agent(shop: ShopRepo, prompt: str, today: str, attempts=(0.5, 1.5)):
    """Run the agent; on ModelErrorException retry with backoff (a fresh Agent, same ShopRepo so a branch already made is reused).
    Never retry once a PR exists."""
    AGENT_STATS["runs"] += 1
    for i in range(len(attempts) + 1):
        agent = Agent(model=BedrockModel(model_id=MODEL_ID, region_name=REGION, temperature=0 if i == 0 else 0.3, max_tokens=2000),
                      tools=make_tools(shop), system_prompt=SYSTEM.format(today=today), callback_handler=None)
        try:
            result = agent(prompt)
            if i:
                AGENT_STATS["retry_ok"] += 1
            return result
        except Exception as e:
            if not _is_model_error(e) or shop.pr_number:
                raise
            AGENT_STATS["model_errors"] += 1
            if i < len(attempts):
                AGENT_STATS["retries"] += 1
                time.sleep(attempts[i])
            else:
                AGENT_STATS["gave_up"] += 1
                raise
    raise RuntimeError("unreachable")


@app.post("/change")
def change(req: ChangeReq):
    t0 = time.time()
    try:
        d = datetime.date.fromisoformat(req.today)
    except ValueError:
        raise HTTPException(400, "today must be yyyy-mm-dd")
    intent, iu = safe_extract_intent(req.request, today=req.today, weekday=d.strftime("%A"))
    stats = {"intent": dict(INTENT_STATS), "agent": dict(AGENT_STATS)}
    base = {"intent": {k: intent.get(k) for k in ("language", "action", "target", "summary_en", "summary_ta", "reject_reason")}}
    in_tok, out_tok = iu.get("inputTokens", 0), iu.get("outputTokens", 0)

    if intent["action"] in ("reject", "clarify"):
        status = "rejected" if intent["action"] == "reject" else "clarify"
        msg = strip_thinking(intent.get("question_ta") or intent.get("summary_ta") or intent.get("summary_en") or "")
        if status == "rejected" and not msg:
            msg = "இதை என்னால் மாற்ற முடியாது. கடை தகவல்கள் (offers, products, நேரம், தொடர்பு) மட்டும் மாற்றலாம்."
        log.info("intent_%s %s", status, json.dumps(stats))
        return {**base, "status": status, "answer": msg, "usage": {"inputTokens": in_tok, "outputTokens": out_tok},
                "stats": stats, "seconds": round(time.time() - t0, 2)}

    shop = ShopRepo(REPO, get_token())
    prompt = (f"Owner request: {req.request}\n\nInterpreted as: {intent.get('summary_en')} "
              f"(action={intent['action']}, target file={TARGET_FILES.get(intent['target'])}). "
              f"Details: {json.dumps({k: intent.get(k) for k in ('offer','product','hours','contact','match') if intent.get(k)}, ensure_ascii=False)}")
    result = run_agent(shop, prompt, req.today)
    u = _usage(result)
    in_tok += u["inputTokens"]; out_tok += u["outputTokens"]
    blocked = any(str(e["outcome"]).startswith("blocked by policy") for e in shop.events)
    busy = any("already has an open change request" in str(e["outcome"]) for e in shop.events)   # not a policy refusal: a change is waiting
    status = "ok" if shop.pr_number else ("busy" if busy else ("blocked" if blocked else "no_change"))
    stats = {"intent": dict(INTENT_STATS), "agent": dict(AGENT_STATS)}
    log.info("change status=%s tokens=%s/%s stats=%s", status, in_tok, out_tok, json.dumps(stats))
    return {**base, "status": status, "answer": strip_thinking(str(result)), "branch": shop.branch,
            "pr_number": shop.pr_number, "pr_url": shop.pr_url,
            "usage": {"inputTokens": in_tok, "outputTokens": out_tok, "cycles": u["cycles"]},
            "tool_events": shop.events, "stats": stats, "seconds": round(time.time() - t0, 2)}
