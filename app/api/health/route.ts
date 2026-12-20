import { adminDb } from "../../../lib/backend";

// Keep-alive target: runs one tiny DB query so the free-plan backend counts as in use. Returns no data.
export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await adminDb().from("shops").select("id").limit(1);
  return Response.json({ ok: !error }, { status: error ? 503 : 200, headers: { "cache-control": "no-store" } });
}
