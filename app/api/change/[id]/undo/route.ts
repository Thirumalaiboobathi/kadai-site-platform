import { json, sameOrigin, ownerAndShop } from "../../../../../lib/http";

// STUB (Phase 1): checks who is calling, changes nothing. The real undo arrives in a later phase.
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Bad origin." }, 403);
  const ctx = await ownerAndShop();
  if ("error" in ctx) return ctx.error;
  return json({ stubbed: true, message: "undo is not switched on yet. Nothing was changed." }, 501);
}
