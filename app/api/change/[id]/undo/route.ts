import { json, sameOrigin, ownerAndShop } from "../../../../../lib/http";
import { mergePr, deleteBranch, revertOnMain } from "../../../../../lib/github";
import { releasePreview } from "../../../../../lib/preview";
import { activeDeploymentId, rollbackTo } from "../../../../../lib/production";
import { runUndo, publishingDisabled, PREVIEW_MODE_MESSAGE } from "../../../../../lib/flows";

export const maxDuration = 60;

// Undo, only for the shop's latest approved change that is already live.
//   Step 1: Amplify rollback of production to the deployment that was live before (instant, nothing rebuilt).
//   Step 2: revert commit on main (through a PR, main is protected), so the next deploy does not bring the change back.
// If step 2 fails after step 1 worked, the dashboard shows a clear warning and a "Finish undo" retry. Never silent.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json({ error: "Bad origin." }, 403);
  const ctx = await ownerAndShop();
  if ("error" in ctx) return ctx.error;
  if (publishingDisabled(process.env)) return json({ error: PREVIEW_MODE_MESSAGE }, 403);
  const { id } = await params;
  const r = await runUndo({ db: ctx.db, user: ctx.user, shop: ctx.shop, id, deps: { mergePr, deleteBranch, activeDeploymentId, rollbackTo, revertOnMain, releasePreview } });
  return json(r.body, r.status);
}
