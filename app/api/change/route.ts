import { callAgent } from "../../../lib/agent";
import { stripThinking } from "../../../lib/thinking";
import { plainText } from "../../../lib/plain";
import { NOTE } from "../../../lib/notes";
import { json, sameOrigin, ownerAndShop, todayIST } from "../../../lib/http";
import { expireStale } from "../../../lib/expire";
import { overDailyCap, LIMIT_MESSAGE } from "../../../lib/limits";
import { publishingDisabled } from "../../../lib/flows";
import { closePr, deleteBranch, labelPr } from "../../../lib/github";

export const maxDuration = 120;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Bad origin." }, 403);
  const ctx = await ownerAndShop();
  if ("error" in ctx) return ctx.error;
  const { user, db, shop } = ctx;

  const body = await req.json().catch(() => ({}));
  const text = typeof body.request === "string" ? body.request.trim() : "";
  if (text.length < 2 || text.length > 500) return json({ error: "Please write your request in 2 to 500 characters." }, 400);

  // Old waiting changes are cancelled first, so an expired one never blocks a new request.
  await expireStale({ db, deps: { closePr, deleteBranch }, shopId: shop.id }).catch((e) => console.error("lazy expire failed", e));
  if (await overDailyCap(db, shop.id)) return json({ error: LIMIT_MESSAGE, error_code: "daily_cap" }, 429);

  // One open change request per shop: enforced by a partial unique index.
  const ins = await db.from("change_requests")
    .insert({ shop_id: shop.id, owner_id: user.id, request_text: text, status: "processing" }).select().single();
  if (ins.error) {
    const conflict = ins.error.code === "WRITE_CONFLICT" || ins.error.code === "23505";
    return json({ error: conflict
      ? "You already have a change waiting. Approve or cancel it first. (ஏற்கனவே ஒரு மாற்றம் காத்திருக்கிறது.)"
      : "Could not save your request." }, conflict ? 409 : 500);
  }
  const cr = ins.data;
  await db.from("change_history").insert({ shop_id: shop.id, change_request_id: cr.id, owner_id: user.id, kind: "requested", summary: `You asked: ${text}` });

  const finish = async (patch: Record<string, unknown>, kind: string, summary: string) => {
    const { data } = await db.from("change_requests").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", cr.id).eq("owner_id", user.id).select().single();
    await db.from("change_history").insert({ shop_id: shop.id, change_request_id: cr.id, owner_id: user.id, kind, summary });
    return json({ change: data });
  };

  try {
    const r = await callAgent(text, todayIST());
    const answer = plainText(stripThinking(r.answer));
    const tokens = { tokens_in: r.usage?.inputTokens ?? null, tokens_out: r.usage?.outputTokens ?? null };
    if (r.status === "ok" && r.pr_number) {
      // PRs opened from the preview environment are test PRs on the real shop repo: label them so they are easy to spot and clean up.
      if (publishingDisabled(process.env)) {
        await labelPr(shop.github_repo, r.pr_number, "preview-test", "Opened from the Kadai Site preview environment (test only)").catch((e) => console.error("label failed", e));
      }
      // The agent's own wording talks about "change requests" and PRs. The owner gets plain wording instead.
      return finish({ status: "building", summary: "Your change is ready. I am building a preview so you can look at it before it goes live.", branch: r.branch, pr_number: r.pr_number, pr_url: r.pr_url, ...tokens },
        "requested", "Your change is ready. A preview is being built.");
    }
    // rejected / clarify / blocked / no_change: nothing was changed
    return finish({ status: "rejected", error_code: r.status, summary: answer || "Nothing was changed.", ...tokens }, "rejected", `Nothing changed. ${NOTE[r.status] ?? answer}`.slice(0, 500));
  } catch (e) {
    console.error("agent call failed", e);
    return finish({ status: "failed", error_code: "agent_failed", error: "The assistant could not finish this request. Nothing was changed. Please try again." }, "failed", "The assistant could not finish this request.");
  }
}
