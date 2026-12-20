import { adminDb } from "../../../lib/backend";

// Keep-alive target (once every 3 days): runs one tiny DB query so the free-plan backend counts as in use. Returns no data.
// The URL is public, so the query runs at most once an hour per server instance: a bot hammering it must not keep the database awake and burn BCU-hours.
export const dynamic = "force-dynamic";
const MIN_GAP_MS = 60 * 60_000;
let lastQuery = 0;

export async function GET() {
  const headers = { "cache-control": "no-store" };
  if (Date.now() - lastQuery < MIN_GAP_MS) return Response.json({ ok: true, cached: true }, { headers });
  const { error } = await adminDb().from("shops").select("id").limit(1);
  if (!error) lastQuery = Date.now();
  return Response.json({ ok: !error }, { status: error ? 503 : 200, headers });
}
