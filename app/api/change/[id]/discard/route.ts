import { json, sameOrigin, ownerAndShop, history } from "../../../../../lib/http";
import { closePr, deleteBranch } from "../../../../../lib/github";
import { releasePreview } from "../../../../../lib/preview";

// Cancel a change that is waiting for approval: closes its PR, nothing reaches the website.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json({ error: "Bad origin." }, 403);
  const ctx = await ownerAndShop();
  if ("error" in ctx) return ctx.error;
  const { user, db, shop } = ctx;
  const { id } = await params;
  const { data: cr } = await db.from("change_requests").select("*").eq("id", id).eq("owner_id", user.id).eq("shop_id", shop.id).maybeSingle();
  if (!cr) return json({ error: "Not found." }, 404);
  if (cr.status === "rejected") return json({ change: cr, already: true });
  if (cr.status !== "preview_ready") return json({ error: "Only a change that is waiting for approval can be cancelled." }, 409);
  const upd = await db.from("change_requests").update({ status: "rejected", error_code: "discarded", summary: "You cancelled this change. Nothing was changed.", updated_at: new Date().toISOString() })
    .eq("id", id).eq("owner_id", user.id).eq("status", "preview_ready").select();
  if (upd.data?.length && cr.pr_number) {
    try { await closePr(shop.github_repo, cr.pr_number); if (cr.branch) await deleteBranch(shop.github_repo, cr.branch); } catch (e) { console.error("DISCARD could not close PR", id, e); }
    await releasePreview(shop.amplify_app, { pr: cr.pr_number, branch: cr.branch });   // cancelled: free its preview URLs
    await history(db, shop, user.id, id, "rejected", "You cancelled the change. Nothing was changed.");
  }
  const { data } = await db.from("change_requests").select("*").eq("id", id).single();
  return json({ change: data });
}
