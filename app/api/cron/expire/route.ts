import { json } from "../../../../lib/http";
import { adminDb } from "../../../../lib/backend";
import { cronAuthorized } from "../../../../lib/cron";
import { expireStale } from "../../../../lib/expire";
import { closePr, deleteBranch } from "../../../../lib/github";
import { releasePreview } from "../../../../lib/preview";

// Called every 5 minutes by the scheduler (Lambda kadai-site-cron). Cancels open changes older than 15 minutes.
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return json({ error: "Not allowed." }, 401);
  const r = await expireStale({ db: adminDb(), deps: { closePr, deleteBranch, releasePreview } });
  return json(r);
}
