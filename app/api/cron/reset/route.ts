import { json } from "../../../../lib/http";
import { adminDb } from "../../../../lib/backend";
import { cronAuthorized } from "../../../../lib/cron";
import { runReset } from "../../../../lib/reset";
import { publishingDisabled, PREVIEW_MODE_MESSAGE } from "../../../../lib/flows";
import { resetToSeed } from "../../../../lib/github";

export const maxDuration = 60;

// Called by the scheduler around 3:30 AM IST. Puts the demo shop's content back to the `seed` tag, unless someone is using it.
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return json({ error: "Not allowed." }, 401);
  if (publishingDisabled(process.env)) return json({ error: PREVIEW_MODE_MESSAGE }, 403);   // preview never touches the real shop
  const body = await req.json().catch(() => ({}));
  const results = await runReset({ db: adminDb(), deps: { resetToSeed }, force: body?.force === true });
  return json({ results });
}
