// Approve and Undo logic, with the outside world (GitHub, Amplify) passed in so it can be tested with mocks.
// No imports on purpose: runs under `node --test` as well as in Next.

export type Deps = {
  mergePr(repo: string, pr: number, title: string): Promise<{ sha: string; already: boolean }>;
  deleteBranch(repo: string, branch: string): Promise<unknown>;
  activeDeploymentId(app: string): Promise<string | null>;
  rollbackTo(app: string, deploymentId: string): Promise<{ changed: boolean }>;
  revertOnMain(repo: string, mergeSha: string, pr: number, title: string): Promise<{ sha: string; pr?: number }>;
  /** Frees the preview URLs (PR + branch) of a change that has ended. Best effort: a failure never fails the change. */
  releasePreview?(app: string, targets: { pr?: number | null; branch?: string | null } | { pr?: number | null; branch?: string | null }[]): Promise<unknown>;
};
type Ctx = { db: any; deps: Deps; user: { id: string }; shop: { id: string; github_repo: string; amplify_app: string }; id: string };
export type Result = { status: number; body: Record<string, unknown> };

export const PREVIEW_MODE_MESSAGE = "Preview mode: publishing is disabled";
/** Preview environment must never touch the real shop. Enforced server-side by the routes. */
export function publishingDisabled(env: Record<string, string | undefined>): boolean {
  return env.PUBLISHING_DISABLED === "true" || env.AMPLIFY_ENVIRONMENT_NAME === "preview";
}

const now = () => new Date().toISOString();
/** A change has ended: delete its preview URLs so they do not pile up against Amplify's 48-URL limit. Never throws. */
async function release(deps: Deps, app: string, targets: Parameters<NonNullable<Deps["releasePreview"]>>[1]) {
  try { await deps.releasePreview?.(app, targets); } catch (e) { console.error("RELEASE preview URLs failed", e); }
}
async function history(db: any, shop: Ctx["shop"], userId: string, crId: string, kind: string, summary: string) {
  await db.from("change_history").insert({ shop_id: shop.id, change_request_id: crId, owner_id: userId, kind, summary: summary.slice(0, 500) });
}

export async function runApprove({ db, deps, user, shop, id }: Ctx): Promise<Result> {
  const { data: cr } = await db.from("change_requests").select("*").eq("id", id).eq("owner_id", user.id).eq("shop_id", shop.id).maybeSingle();
  if (!cr) return { status: 404, body: { error: "Not found." } };
  if (["approving", "approved", "undoing", "rolled_back"].includes(cr.status)) return { status: 200, body: { change: cr, already: true } };   // double click
  if (cr.status === "rejected" && cr.error_code === "expired") return { status: 409, body: { error: "Nothing changed — expired. This change waited more than 15 minutes and was cancelled. Please send your request again. / காலாவதியானது. மீண்டும் கேளுங்கள்." } };
  if (cr.status !== "preview_ready" || !cr.pr_number) return { status: 409, body: { error: "This change is not ready to be published." } };

  // Claim it: only one request can move preview_ready -> approving.
  const claim = await db.from("change_requests").update({ status: "approving", error: null, error_code: null, updated_at: now() })
    .eq("id", id).eq("owner_id", user.id).eq("status", "preview_ready").select();
  if (!claim.data?.length) {
    const { data: cur } = await db.from("change_requests").select("*").eq("id", id).eq("owner_id", user.id).single();
    return { status: 200, body: { change: cur, already: true } };
  }

  const back = async (patch: Record<string, unknown>, summary: string): Promise<Result> => {
    const { data } = await db.from("change_requests").update({ ...patch, updated_at: now() }).eq("id", id).eq("owner_id", user.id).select().single();
    await history(db, shop, user.id, id, "failed", summary);
    return { status: 200, body: { change: data } };
  };

  try {
    const prev = await deps.activeDeploymentId(shop.amplify_app).catch((e) => { console.error("APPROVE could not read the live deployment", e); return null; });
    const m = await deps.mergePr(shop.github_repo, cr.pr_number, `Change: ${cr.request_text}`);
    const { data } = await db.from("change_requests").update({
      status: "approved", merge_sha: m.sha, merged_at: now(), prev_deployment_id: prev, error: null, error_code: null, updated_at: now(),
    }).eq("id", id).eq("owner_id", user.id).select().single();
    await history(db, shop, user.id, id, "approved", "You approved the change. It is being published to your website.");
    if (cr.branch) await deps.deleteBranch(shop.github_repo, cr.branch);
    await release(deps, shop.amplify_app, { pr: cr.pr_number, branch: cr.branch });   // approved: the preview is no longer needed
    return { status: 200, body: { change: data } };
  } catch (e: any) {
    console.error("APPROVE merge failed", id, e);
    const gone = e && (e.status === 405 || e.status === 409 || e.status === 404);
    return gone
      ? back({ status: "failed", error_code: "merge_conflict", error: "Your website changed while you were looking at the preview, so this change could not be published. Nothing was changed. Please send your request again." }, "The change could not be published because the website changed. Nothing was changed.")
      : back({ status: "preview_ready", error_code: "merge_failed", error: "We could not publish your change just now. Nothing was changed. Please tap Approve again." }, "Publishing failed. Nothing was changed. You can tap Approve again.");
  }
}

export async function runUndo({ db, deps, user, shop, id }: Ctx): Promise<Result> {
  const { data: cr } = await db.from("change_requests").select("*").eq("id", id).eq("owner_id", user.id).eq("shop_id", shop.id).maybeSingle();
  if (!cr) return { status: 404, body: { error: "Not found." } };
  const title = String(cr.request_text).slice(0, 60);

  const step2 = async (): Promise<Result> => {
    try {
      const rv = await deps.revertOnMain(shop.github_repo, cr.merge_sha, cr.pr_number, title);
      await release(deps, shop.amplify_app, [{ pr: cr.pr_number, branch: cr.branch }, { pr: rv?.pr, branch: `kadai/undo-${cr.pr_number}` }]);   // undone: the change's and the undo PR's URLs
      const { data } = await db.from("change_requests").update({ undo_warning: null, error_code: null, error: null, updated_at: now() }).eq("id", id).eq("owner_id", user.id).select().single();
      await history(db, shop, user.id, id, "undone", "The undo is complete and saved in your website's files.");
      return { status: 200, body: { change: data } };
    } catch (e) {
      console.error("UNDO_STEP2_FAILED rollback done but revert commit failed", id, e);
      const warning = "Your website is showing the earlier version again, but the undo is not saved in your website's files yet. If you publish another change before this is finished, the undone change could come back. Please tap Finish undo.";
      const { data } = await db.from("change_requests").update({ undo_warning: warning, error_code: "revert_failed", updated_at: now() }).eq("id", id).eq("owner_id", user.id).select().single();
      await history(db, shop, user.id, id, "warning", "Warning: the earlier version is showing, but the undo is not saved in your website's files yet. Tap Finish undo.");
      return { status: 200, body: { change: data } };
    }
  };

  if (cr.status === "rolled_back") return cr.undo_warning ? step2() : { status: 200, body: { change: cr, already: true } };   // retry of step 2 only
  if (cr.status === "undoing") return { status: 200, body: { change: cr, already: true } };
  if (cr.status !== "approved" || !cr.live_at) return { status: 409, body: { error: "You can undo a change once it is live on your website." } };

  const { data: latest } = await db.from("change_requests").select("id").eq("shop_id", shop.id).eq("owner_id", user.id).eq("status", "approved").order("merged_at", { ascending: false }).limit(1).maybeSingle();
  if (latest?.id !== id) return { status: 409, body: { error: "Only your latest change can be undone." } };
  if (!cr.prev_deployment_id) return { status: 409, body: { error: "There is no earlier version to go back to." } };

  const claim = await db.from("change_requests").update({ status: "undoing", error: null, error_code: null, updated_at: now() }).eq("id", id).eq("owner_id", user.id).eq("status", "approved").select();
  if (!claim.data?.length) { const { data } = await db.from("change_requests").select("*").eq("id", id).single(); return { status: 200, body: { change: data, already: true } }; }

  try {
    await deps.rollbackTo(shop.amplify_app, cr.prev_deployment_id);
  } catch (e) {
    console.error("UNDO_STEP1_FAILED rollback", id, e);
    const { data } = await db.from("change_requests").update({ status: "approved", error_code: "rollback_failed", error: "We could not go back to the earlier version just now. Your website still shows the new version. Please tap Undo again.", updated_at: now() }).eq("id", id).eq("owner_id", user.id).select().single();
    await history(db, shop, user.id, id, "failed", "Undo did not work. Your website still shows the new version. You can tap Undo again.");
    return { status: 200, body: { change: data } };
  }
  await db.from("change_requests").update({ status: "rolled_back", rolled_back_at: now(), undo_warning: "Finishing the undo...", error_code: null, updated_at: now() }).eq("id", id).eq("owner_id", user.id);
  await history(db, shop, user.id, id, "undone", "Your website is back to the earlier version.");
  return step2();
}
