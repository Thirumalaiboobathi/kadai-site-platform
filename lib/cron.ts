import { timingSafeEqual } from "node:crypto";

/** The scheduled jobs (EventBridge Scheduler -> Lambda) send the shared secret in x-cron-secret. */
export function cronAuthorized(req: Request): boolean {
  const want = (process.env.CRON_SECRET ?? "").trim();
  const got = (req.headers.get("x-cron-secret") ?? "").trim();
  if (!want || want.length < 24 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
