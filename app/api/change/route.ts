import { callAgent } from "../../../lib/agent";
import { NOTE, NOTE_SHORT } from "../../../lib/notes";
import { readySummary } from "../../../lib/intentSummary";
import { isVague } from "../../../lib/vague";
import { json, sameOrigin, ownerAndShop, todayIST } from "../../../lib/http";
import { expireStale } from "../../../lib/expire";
import { overDailyCap, overIpCap, capFor, isDemoUser, limitMessage, ipLimitMessage } from "../../../lib/limits";
import { clientIp, ipHash } from "../../../lib/clientIp";
import { publishingDisabled } from "../../../lib/flows";
import { runReset, LAZY_QUIET_MIN } from "../../../lib/reset";
import { closePr, deleteBranch, labelPr, resetToSeed } from "../../../lib/github";
import { releasePreview, sweepPreview } from "../../../lib/preview";

export const maxDuration = 120;

// Opened by the dashboard on load: cancels this shop's waiting changes that are older than 15 minutes. No scheduler needed.
export async function GET() {
  const ctx = await ownerAndShop();
  if ("error" in ctx) return ctx.error;
  const { db, shop } = ctx;
  const r = await expireStale({ db, deps: { closePr, deleteBranch, releasePreview }, shopId: shop.id }).catch((e) => { console.error("sweep failed", e); return { expired: 0 }; });
  // Safety sweep: Amplify serves at most 48 PR/branch URLs per environment. Above 30, delete the oldest ones whose PR is closed.
  // Amplify creates an undo PR's URL a few seconds AFTER the undo finished, so for 30 minutes after an undo every closed URL is swept, not only above 30.
  const since = new Date(Date.now() - 30 * 60_000).toISOString();
  const recentUndo = ((await db.from("change_requests").select("id").eq("shop_id", shop.id).gte("rolled_back_at", since).limit(1)).data?.length ?? 0) > 0;
  const urls = await sweepPreview(shop.amplify_app, shop.github_repo, recentUndo ? 0 : undefined);
  return json({ ...r, preview_urls: urls.total, preview_urls_deleted: urls.deleted.length });
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Bad origin." }, 403);
  const ctx = await ownerAndShop();
  if ("error" in ctx) return ctx.error;
  const { user, db, shop } = ctx;

  const body = await req.json().catch(() => ({}));
  const text = typeof body.request === "string" ? body.request.trim() : "";
  if (text.length < 2 || text.length > 500) return json({ error: "Please write your request in 2 to 500 characters." }, 400);

  // Old waiting changes are cancelled first, so an expired one never blocks a new request.
  await expireStale({ db, deps: { closePr, deleteBranch, releasePreview }, shopId: shop.id }).catch((e) => console.error("lazy expire failed", e));
  // Demo shop only: the first request after 2+ quiet hours puts the shop back to its seed content first (production only; preview never touches the real shop).
  if (shop.is_demo && !publishingDisabled(process.env)) {
    await runReset({ db, deps: { resetToSeed }, shopId: shop.id, quietMin: LAZY_QUIET_MIN, onceHours: 0 }).catch((e) => console.error("lazy reset failed", e));
  }
  // Caps are per user, not per shop: demo@example.com 20 a day, everyone else 40. The shared demo login also gets 5 an hour per network address.
  const email = (user as { email?: string }).email;
  const cap = capFor(email);
  if (await overDailyCap(db, user.id, new Date(), cap)) return json({ error: limitMessage(cap), error_code: "daily_cap" }, 429);
  let ip: string | null = null;   // keyed hash, stored on the demo account's rows only
  if (isDemoUser(email)) {
    ip = await ipHash(clientIp(req.headers), process.env.DEMO_PASSWORD ?? "kadai");
    if (await overIpCap(db, user.id, ip)) return json({ error: ipLimitMessage(), error_code: "ip_cap" }, 429);
  }

  // Greetings and "help" cannot be a change: answer with examples (English + Tamil) and never call the model.
  if (isVague(text)) {
    const v = await db.from("change_requests").insert({ shop_id: shop.id, owner_id: user.id, request_text: text, status: "rejected", error_code: "clarify", summary: NOTE.clarify, client_ip_hash: ip }).select().single();
    if (v.error) return json({ error: "Could not save your request." }, 500);
    await db.from("change_history").insert([
      { shop_id: shop.id, change_request_id: v.data.id, owner_id: user.id, kind: "requested", summary: `You asked: ${text}` },
      { shop_id: shop.id, change_request_id: v.data.id, owner_id: user.id, kind: "rejected", summary: `Nothing changed. ${NOTE_SHORT.clarify}` },
    ]);
    return json({ change: v.data });
  }

  // One open change request per shop: enforced by a partial unique index.
  const ins = await db.from("change_requests")
    .insert({ shop_id: shop.id, owner_id: user.id, request_text: text, status: "processing", client_ip_hash: ip }).select().single();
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
    const tokens = { tokens_in: r.usage?.inputTokens ?? null, tokens_out: r.usage?.outputTokens ?? null };
    if (r.status === "ok" && r.pr_number) {
      // PRs opened from the preview environment are test PRs on the real shop repo: label them so they are easy to spot and clean up.
      if (publishingDisabled(process.env)) {
        await labelPr(shop.github_repo, r.pr_number, "preview-test", "Opened from the Kadai Site preview environment (test only)").catch((e) => console.error("label failed", e));
      }
      // The agent's own wording talks about "change requests" and PRs. The owner gets plain wording instead.
      return finish({ status: "building", summary: readySummary(r.intent), branch: r.branch, pr_number: r.pr_number, pr_url: r.pr_url, ...tokens },
        "requested", "Your change is ready. A preview is being built.");
    }
    // The agent may have pushed a branch before deciding there was nothing to change: delete it and its preview URL so it cannot pile up.
    if (r.branch && !r.pr_number) {
      await deleteBranch(shop.github_repo, r.branch).catch((e) => console.error("stray branch delete failed", e));
      await releasePreview(shop.amplify_app, { branch: r.branch });
    }
    // rejected / clarify / blocked / no_change: nothing was changed
    // The model's own words (r.answer) are never stored or shown: only the fixed notes.
    const note = NOTE[r.status] ?? NOTE.rejected;
    return finish({ status: "rejected", error_code: r.status, summary: note, ...tokens }, "rejected", `Nothing changed. ${NOTE_SHORT[r.status] ?? note}`.slice(0, 500));
  } catch (e) {
    console.error("agent call failed", e);
    return finish({ status: "failed", error_code: "agent_failed", error: "The assistant could not finish this request. Nothing was changed. Please try again." }, "failed", "The assistant could not finish this request.");
  }
}
