"""Run real shopkeeper messages through the INTENT step only (Amazon Nova Pro on Bedrock; no GitHub, no pull request, no preview)
and write a pass/fail report you can fill in.

  python eval/run_eval.py                 # reads eval/real_requests.txt, writes eval/report.csv and eval/report.md
  python eval/run_eval.py --today 2027-01-10   # pretend today is this date (relative dates like "naalaiku" depend on it)

The report has an `expected` column. Fill it in report.csv (Excel is fine) and run the script again: your expected values are kept
(matched by the request text), and `result` becomes PASS or FAIL. Cost: about $0.003 per request. Needs AWS credentials with Bedrock access.
Greetings and "help" are answered by the platform without the model (lib/vague.ts); this script asks that same code, so they show as `vague`.
"""
import csv, datetime, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "agent"))
COLS = ["request", "language", "action", "target", "details", "expected", "result", "notes"]


def parse_requests(text):
    """-> [(request, expected_or_empty)] from the txt format."""
    out = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        req, _, exp = line.partition(" || ")
        out.append((req.strip(), exp.strip()))
    return out


def outcome(action, target, vague=False):
    if vague:
        return "vague"
    return f"{action}:{target}" if action in ("add", "update", "remove") else action


def judge(expected, got_action, got_target, vague=False):
    """PASS / FAIL, or '' when there is no expected value yet. expected is 'action:target', 'action' or 'vague'."""
    exp = (expected or "").strip().lower()
    if not exp:
        return ""
    if exp == "vague":
        return "PASS" if vague else "FAIL"
    if vague:
        return "FAIL"
    if ":" in exp:
        a, t = exp.split(":", 1)
        return "PASS" if (a, t) == (got_action, got_target) else "FAIL"
    return "PASS" if exp == got_action else "FAIL"


def vague_flags(requests):
    """Ask the platform's own isVague() (lib/vague.ts) so there is one source of truth. If node is missing, nothing is treated as vague."""
    try:
        code = ("import { isVague } from './lib/vague.ts'; const r = JSON.parse(require('fs').readFileSync(0,'utf8')); "
                "process.stdout.write(JSON.stringify(r.map(isVague)))")
        p = subprocess.run(["node", "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", code.replace("require('fs')", "(await import('node:fs'))")],
                           input=json.dumps(requests), capture_output=True, text=True, cwd=ROOT, encoding="utf-8", timeout=60)
        flags = json.loads(p.stdout)
        if len(flags) == len(requests):
            return flags
    except Exception as e:
        print("warning: could not run lib/vague.ts, greetings will go to the model:", e, file=sys.stderr)
    return [False] * len(requests)


def key_details(intent):
    d = {k: intent[k] for k in ("match", "offer", "product", "hours", "contact", "reject_reason") if intent.get(k)}
    return json.dumps(d, ensure_ascii=False)


def main(argv):
    today = argv[argv.index("--today") + 1] if "--today" in argv else datetime.date.today().isoformat()
    src = os.path.join(HERE, "real_requests.txt")
    items = parse_requests(open(src, encoding="utf-8").read())
    csv_path = os.path.join(HERE, "report.csv")
    kept = {}
    if os.path.exists(csv_path):
        with open(csv_path, encoding="utf-8-sig", newline="") as f:
            for row in csv.DictReader(f):
                if (row.get("expected") or "").strip():
                    kept[row["request"]] = row["expected"].strip()
    from intent import safe_extract_intent   # imported late so --help style errors do not need boto3
    weekday = datetime.date.fromisoformat(today).strftime("%A")
    flags = vague_flags([r for r, _ in items])
    rows, tin, tout = [], 0, 0
    for (req, exp_txt), is_vague in zip(items, flags):
        expected = exp_txt or kept.get(req, "")
        if is_vague:
            rows.append(dict(request=req, language="", action="", target="", details="(answered with examples, no model call)", expected=expected, result=judge(expected, "", "", True), notes=""))
            continue
        intent, usage = safe_extract_intent(req, today=today, weekday=weekday)
        tin += usage.get("inputTokens", 0); tout += usage.get("outputTokens", 0)
        a, t = intent.get("action", ""), intent.get("target", "")
        rows.append(dict(request=req, language=intent.get("language", ""), action=a, target=t, details=key_details(intent), expected=expected,
                         result=judge(expected, a, t), notes="model failed twice, asked to rephrase" if intent.get("error") else ""))
    with open(csv_path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLS); w.writeheader(); w.writerows(rows)
    done = [r for r in rows if r["result"]]
    passed = sum(1 for r in done if r["result"] == "PASS")
    lines = [f"# Intent eval report", "", f"Run {datetime.datetime.now().isoformat(timespec='seconds')}, today={today}. {len(rows)} requests, {len(done)} with an expected outcome: **{passed} PASS, {len(done) - passed} FAIL**. Tokens in/out: {tin}/{tout}.", "",
             "| # | request | got | expected | result |", "|---|---|---|---|---|"]
    for i, r in enumerate(rows, 1):
        got = "vague" if r["details"].startswith("(answered") else outcome(r["action"], r["target"])
        lines.append(f"| {i} | {r['request'].replace('|', '/')} | {got} | {r['expected'] or ''} | {r['result'] or 'fill in expected'} |")
    open(os.path.join(HERE, "report.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print("\n".join(lines))
    print(f"\nWrote {csv_path}. Fill the `expected` column and run again.")
    return 0 if passed == len(done) else 1


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv[1:]))
