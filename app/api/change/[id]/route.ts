import { findPreviewUrl } from "../../../../lib/preview";
import { json, ownerAndShop } from "../../../../lib/http";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await ownerAndShop();
  if ("error" in ctx) return ctx.error;
  const { user, db, shop } = ctx;
  const { data: cr } = await db.from("change_requests").select("*").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!cr) return json({ error: "Not found." }, 404);

  if (cr.status === "building" && cr.pr_number) {
    try {
      const p = await findPreviewUrl(shop.amplify_app, cr.pr_number);
      const touch = { updated_at: new Date().toISOString() };
      if (p.state === "ready") {
        const { data } = await db.from("change_requests").update({ status: "preview_ready", preview_url: p.url, ...touch }).eq("id", id).eq("owner_id", user.id).select().single();
        await db.from("change_history").insert({ shop_id: shop.id, change_request_id: id, owner_id: user.id, kind: "previewed", summary: "A preview of your change is ready to look at." });
        return json({ change: data });
      }
      if (p.state === "failed") {
        const { data } = await db.from("change_requests").update({ status: "failed", error: "The preview could not be built.", ...touch }).eq("id", id).eq("owner_id", user.id).select().single();
        await db.from("change_history").insert({ shop_id: shop.id, change_request_id: id, owner_id: user.id, kind: "failed", summary: "The preview could not be built." });
        return json({ change: data });
      }
    } catch (e) { console.error("preview lookup failed", e); }
  }
  return json({ change: cr });
}
