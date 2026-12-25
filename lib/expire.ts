// Open changes that nobody approved or cancelled expire after 15 minutes: PR closed, history row, nothing changed.
// No imports on purpose: runs under `node --test` as well as in Next.

export const EXPIRE_AFTER_MIN = 15;
export const EXPIRED_NOTE = "Nothing changed — expired. This change waited more than 15 minutes, so it was cancelled. Please send your request again. / எதுவும் மாற்றப்படவில்லை — காலாவதியானது. 15 நிமிடங்களுக்கு மேல் காத்திருந்ததால் ரத்து செய்யப்பட்டது. மீண்டும் கேளுங்கள்.";
export const OPEN_STATUSES = ["processing", "building", "preview_ready"];

export type ExpireDeps = {
  closePr(repo: string, pr: number): Promise<unknown>;
  deleteBranch(repo: string, branch: string): Promise<unknown>;
  /** Frees the change's preview URLs (PR + branch). Best effort. */
  releasePreview?(app: string, target: { pr?: number | null; branch?: string | null }): Promise<unknown>;
};

/** Expires every open change older than 15 minutes (optionally only one shop's). Safe to run often and in parallel. */
export async function expireStale({ db, deps, now = new Date(), shopId }: { db: any; deps: ExpireDeps; now?: Date; shopId?: string }): Promise<{ expired: number }> {
  const cutoff = new Date(now.getTime() - EXPIRE_AFTER_MIN * 60_000).toISOString();
  let q = db.from("change_requests").select("*").in("status", OPEN_STATUSES).lt("created_at", cutoff).limit(50);
  if (shopId) q = q.eq("shop_id", shopId);
  const { data: rows } = await q;
  if (!rows?.length) return { expired: 0 };
  const { data: shops } = await db.from("shops").select("id,github_repo,amplify_app");
  const repo = new Map<string, string>((shops ?? []).map((s: any) => [s.id, s.github_repo]));
  const app = new Map<string, string>((shops ?? []).map((s: any) => [s.id, s.amplify_app]));

  let expired = 0;
  for (const cr of rows) {
    // Claim it: only the sweep that still sees the same open status wins (an Approve in flight is 'approving' and is never touched).
    const claim = await db.from("change_requests")
      .update({ status: "rejected", error_code: "expired", summary: "This change expired. Nothing was changed.", updated_at: now.toISOString() })
      .eq("id", cr.id).in("status", OPEN_STATUSES).select();
    if (!claim.data?.length) continue;
    expired++;
    const r = repo.get(cr.shop_id);
    if (r && cr.pr_number) {
      try { await deps.closePr(r, cr.pr_number); if (cr.branch) await deps.deleteBranch(r, cr.branch); }
      catch (e) { console.error("EXPIRE could not close PR", cr.id, e); }
    }
    const a = app.get(cr.shop_id);
    if (a && deps.releasePreview) await deps.releasePreview(a, { pr: cr.pr_number, branch: cr.branch }).catch((e) => console.error("EXPIRE could not free preview URLs", cr.id, e));
    await db.from("change_history").insert({ shop_id: cr.shop_id, change_request_id: cr.id, owner_id: cr.owner_id, kind: "expired", summary: "Nothing changed — expired. This change waited more than 15 minutes and was cancelled." });
  }
  return { expired };
}
