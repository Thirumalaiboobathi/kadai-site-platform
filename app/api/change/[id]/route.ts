import { findPreviewUrl } from "../../../../lib/preview";
import { findLive } from "../../../../lib/production";
import { prFileVersions } from "../../../../lib/github";
import { buildCard } from "../../../../lib/diff";
import { json, ownerAndShop, history } from "../../../../lib/http";
import { expireStale, OPEN_STATUSES } from "../../../../lib/expire";
import { closePr, deleteBranch } from "../../../../lib/github";
import { releasePreview } from "../../../../lib/preview";

// Polled by the dashboard. Moves a change forward when the outside world has moved:
//   building -> preview_ready (PR preview built) or failed;   approved -> live (production deployment of the merge finished).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await ownerAndShop();
  if ("error" in ctx) return ctx.error;
  const { user, db, shop } = ctx;
  const { data: cr } = await db.from("change_requests").select("*").eq("id", id).eq("owner_id", user.id).eq("shop_id", shop.id).maybeSingle();
  if (!cr) return json({ error: "Not found." }, 404);
  if (OPEN_STATUSES.includes(cr.status)) {   // the owner is looking at it: expire it now if it waited too long
    const r = await expireStale({ db, deps: { closePr, deleteBranch, releasePreview }, shopId: shop.id }).catch(() => ({ expired: 0 }));
    if (r.expired) return json({ change: (await db.from("change_requests").select("*").eq("id", id).single()).data });
  }
  const touch = () => ({ updated_at: new Date().toISOString() });
  const upd = async (patch: Record<string, unknown>, from: string) =>
    (await db.from("change_requests").update({ ...patch, ...touch() }).eq("id", id).eq("owner_id", user.id).eq("status", from).select()).data?.[0];

  if (cr.status === "building" && cr.pr_number) {
    try {
      const p = await findPreviewUrl(shop.amplify_app, cr.pr_number);
      if (p.state === "ready") {
        let diff: unknown = null;
        try { diff = buildCard(await prFileVersions(shop.github_repo, cr.pr_number)); } catch (e) { console.error("change card failed", id, e); }
        const row = await upd({ status: "preview_ready", preview_url: p.url, diff }, "building");
        if (row) await history(db, shop, user.id, id, "previewed", "A preview of your change is ready to look at.");
        return json({ change: row ?? (await db.from("change_requests").select("*").eq("id", id).single()).data });
      }
      if (p.state === "failed") {
        const row = await upd({ status: "failed", error_code: "preview_failed", error: "The preview of your change could not be built. Nothing on your website was changed. Please try again." }, "building");
        if (row) {
          await history(db, shop, user.id, id, "failed", "The preview could not be built. Nothing was changed.");
          try { await closePr(shop.github_repo, cr.pr_number); if (cr.branch) await deleteBranch(shop.github_repo, cr.branch); } catch (e) { console.error("could not close failed PR", id, e); }
          await releasePreview(shop.amplify_app, { pr: cr.pr_number, branch: cr.branch });
        }
        return json({ change: row ?? cr });
      }
    } catch (e) { console.error("preview lookup failed", e); }
  }

  if (cr.status === "approved" && !cr.live_at && cr.merged_at) {
    try {
      const l = await findLive(shop.amplify_app, new Date(cr.merged_at), cr.prev_deployment_id);
      if (l.state === "live") {
        const { data } = await db.from("change_requests").update({ live_at: new Date().toISOString(), ...touch() }).eq("id", id).eq("owner_id", user.id).is("live_at", null).select().maybeSingle();
        if (data) await history(db, shop, user.id, id, "live", "Your change is live on your website.");
        return json({ change: data ?? (await db.from("change_requests").select("*").eq("id", id).single()).data });
      }
      if (l.state === "failed") {
        const row = await upd({ status: "failed", error_code: "deploy_failed", error: "Your change was approved, but your website could not be updated. Your website still shows the earlier version. Please send your request again." }, "approved");
        if (row) await history(db, shop, user.id, id, "failed", "Publishing to your website did not finish. Your website still shows the earlier version.");
        return json({ change: row ?? cr });
      }
    } catch (e) { console.error("live check failed", e); }
  }
  return json({ change: cr });
}
