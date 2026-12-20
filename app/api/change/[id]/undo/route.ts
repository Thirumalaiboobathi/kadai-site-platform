import { json, sameOrigin, ownerAndShop, history } from "../../../../../lib/http";
import { revertOnMain } from "../../../../../lib/github";
import { rollbackTo } from "../../../../../lib/production";

export const maxDuration = 60;

// Undo, only for the shop's latest approved change that is already live.
//   Step 1: Amplify rollback of production to the deployment that was live before (instant, nothing rebuilt).
//   Step 2: revert commit on main (through a PR, main is protected), so the next deploy does not bring the change back.
// If step 2 fails after step 1 worked, the dashboard shows a clear warning (undo_warning) and a "Finish undo" retry. Never silent.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json({ error: "Bad origin." }, 403);
  const ctx = await ownerAndShop();
  if ("error" in ctx) return ctx.error;
  const { user, db, shop } = ctx;
  const { id } = await params;
  const now = () => new Date().toISOString();

  const { data: cr } = await db.from("change_requests").select("*").eq("id", id).eq("owner_id", user.id).eq("shop_id", shop.id).maybeSingle();
  if (!cr) return json({ error: "Not found." }, 404);
  const title = String(cr.request_text).slice(0, 60);

  const step2 = async () => {
    try {
      await revertOnMain(shop.github_repo, cr.merge_sha, cr.pr_number, title);
      const { data } = await db.from("change_requests").update({ undo_warning: null, error_code: null, error: null, updated_at: now() }).eq("id", id).eq("owner_id", user.id).select().single();
      await history(db, shop, user.id, id, "undone", "The undo is complete and saved in your website's files.");
      return json({ change: data });
    } catch (e) {
      console.error("UNDO_STEP2_FAILED rollback done but revert commit failed", id, e);
      const warning = "Your website is showing the earlier version again, but the undo is not saved in your website's files yet. If you publish another change before this is finished, the undone change could come back. Please tap Finish undo.";
      const { data } = await db.from("change_requests").update({ undo_warning: warning, error_code: "revert_failed", updated_at: now() }).eq("id", id).eq("owner_id", user.id).select().single();
      await history(db, shop, user.id, id, "warning", "Warning: the earlier version is showing, but the undo is not saved in your website's files yet. Tap Finish undo.");
      return json({ change: data });
    }
  };

  // Retry of step 2 only
  if (cr.status === "rolled_back") return cr.undo_warning ? step2() : json({ change: cr, already: true });
  if (cr.status === "undoing") return json({ change: cr, already: true });
  if (cr.status !== "approved" || !cr.live_at) return json({ error: "You can undo a change once it is live on your website." }, 409);

  // only the latest approved change
  const { data: latest } = await db.from("change_requests").select("id").eq("shop_id", shop.id).eq("owner_id", user.id).eq("status", "approved").order("merged_at", { ascending: false }).limit(1).maybeSingle();
  if (latest?.id !== id) return json({ error: "Only your latest change can be undone." }, 409);
  if (!cr.prev_deployment_id) return json({ error: "There is no earlier version to go back to." }, 409);

  const claim = await db.from("change_requests").update({ status: "undoing", error: null, error_code: null, updated_at: now() }).eq("id", id).eq("owner_id", user.id).eq("status", "approved").select();
  if (!claim.data?.length) { const { data } = await db.from("change_requests").select("*").eq("id", id).single(); return json({ change: data, already: true }); }

  try {
    await rollbackTo(shop.amplify_app, cr.prev_deployment_id);
  } catch (e) {
    console.error("UNDO_STEP1_FAILED rollback", id, e);
    const { data } = await db.from("change_requests").update({ status: "approved", error_code: "rollback_failed", error: "We could not go back to the earlier version just now. Your website still shows the new version. Please tap Undo again.", updated_at: now() }).eq("id", id).eq("owner_id", user.id).select().single();
    await history(db, shop, user.id, id, "failed", "Undo did not work. Your website still shows the new version. You can tap Undo again.");
    return json({ change: data });
  }
  await db.from("change_requests").update({ status: "rolled_back", rolled_back_at: now(), undo_warning: "Finishing the undo...", error_code: null, updated_at: now() }).eq("id", id).eq("owner_id", user.id);
  await history(db, shop, user.id, id, "undone", "Your website is back to the earlier version.");
  return step2();
}
