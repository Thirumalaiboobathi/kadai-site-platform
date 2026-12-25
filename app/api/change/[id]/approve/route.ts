import { json, sameOrigin, ownerAndShop } from "../../../../../lib/http";
import { mergePr, deleteBranch, revertOnMain } from "../../../../../lib/github";
import { releasePreview } from "../../../../../lib/preview";
import { activeDeploymentId, rollbackTo } from "../../../../../lib/production";
import { runApprove, publishingDisabled, PREVIEW_MODE_MESSAGE } from "../../../../../lib/flows";

export const maxDuration = 60;

// Approve = merge the shop's single open PR to main. Only this route merges (the agent has no merge tool).
// Checks: signed-in owner, the change belongs to their shop, status is preview_ready. Idempotent: a second click merges nothing.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json({ error: "Bad origin." }, 403);
  const ctx = await ownerAndShop();
  if ("error" in ctx) return ctx.error;
  if (publishingDisabled(process.env)) return json({ error: PREVIEW_MODE_MESSAGE }, 403);
  const { id } = await params;
  const r = await runApprove({ db: ctx.db, user: ctx.user, shop: ctx.shop, id, deps: { mergePr, deleteBranch, activeDeploymentId, rollbackTo, revertOnMain, releasePreview } });
  return json(r.body, r.status);
}
