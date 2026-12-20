import { json, sameOrigin, ownerAndShop, history } from "../../../../../lib/http";
import { GhError, mergePr, deleteBranch } from "../../../../../lib/github";
import { activeDeploymentId } from "../../../../../lib/production";

export const maxDuration = 60;

// Approve = merge the shop's single open PR to main. Only this route merges (the agent has no merge tool).
// Checks: signed-in owner, the change belongs to their shop, status is preview_ready. Idempotent: a second click merges nothing.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json({ error: "Bad origin." }, 403);
  const ctx = await ownerAndShop();
  if ("error" in ctx) return ctx.error;
  const { user, db, shop } = ctx;
  const { id } = await params;

  const { data: cr } = await db.from("change_requests").select("*").eq("id", id).eq("owner_id", user.id).eq("shop_id", shop.id).maybeSingle();
  if (!cr) return json({ error: "Not found." }, 404);
  if (["approving", "approved", "undoing", "rolled_back"].includes(cr.status)) return json({ change: cr, already: true });   // double click
  if (cr.status !== "preview_ready" || !cr.pr_number) return json({ error: "This change is not ready to be published." }, 409);

  // Claim it: only one request can move preview_ready -> approving.
  const claim = await db.from("change_requests").update({ status: "approving", error: null, error_code: null, updated_at: new Date().toISOString() })
    .eq("id", id).eq("owner_id", user.id).eq("status", "preview_ready").select();
  if (!claim.data?.length) {
    const { data: now } = await db.from("change_requests").select("*").eq("id", id).eq("owner_id", user.id).single();
    return json({ change: now, already: true });
  }

  const back = async (patch: Record<string, unknown>, kind: string, summary: string) => {
    const { data } = await db.from("change_requests").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).eq("owner_id", user.id).select().single();
    await history(db, shop, user.id, id, kind, summary);
    return json({ change: data }, 200);
  };

  try {
    const prev = await activeDeploymentId(shop.amplify_app).catch((e) => { console.error("APPROVE could not read the live deployment", e); return null; });
    const m = await mergePr(shop.github_repo, cr.pr_number, `Change: ${cr.request_text}`);
    const { data } = await db.from("change_requests").update({
      status: "approved", merge_sha: m.sha, merged_at: new Date().toISOString(), prev_deployment_id: prev, error: null, error_code: null, updated_at: new Date().toISOString(),
    }).eq("id", id).eq("owner_id", user.id).select().single();
    await history(db, shop, user.id, id, "approved", "You approved the change. It is being published to your website.");
    if (cr.branch) await deleteBranch(shop.github_repo, cr.branch);
    return json({ change: data });
  } catch (e) {
    console.error("APPROVE merge failed", id, e);
    const gone = e instanceof GhError && (e.status === 405 || e.status === 409 || e.status === 404);
    return gone
      ? back({ status: "failed", error_code: "merge_conflict", error: "Your website changed while you were looking at the preview, so this change could not be published. Nothing was changed. Please send your request again." }, "failed", "The change could not be published because the website changed. Nothing was changed.")
      : back({ status: "preview_ready", error_code: "merge_failed", error: "We could not publish your change just now. Nothing was changed. Please tap Approve again." }, "failed", "Publishing failed. Nothing was changed. You can tap Approve again.");
  }
}
