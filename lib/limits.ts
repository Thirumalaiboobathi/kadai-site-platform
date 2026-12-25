// Request caps. Per user per day (a person, not a shop), plus a per-IP hourly cap for the public demo account. No imports on purpose.

export const DEMO_EMAIL = "demo@example.com";
export const DEMO_DAILY_CAP = 20;        // the shared public demo login
export const USER_DAILY_CAP = 40;        // selvi@example.com, judge@example.com and any other invited account
export const DEMO_IP_HOURLY_CAP = 5;     // per network address, demo account only

export const isDemoUser = (email?: string | null) => (email ?? "").trim().toLowerCase() === DEMO_EMAIL;

/** Requests a user may send in 24 hours. */
export const capFor = (email?: string | null): number => (isDemoUser(email) ? DEMO_DAILY_CAP : USER_DAILY_CAP);

export const limitMessage = (cap: number) => `You have reached today's limit of ${cap} requests for your account. Please try again tomorrow. / இன்றைய ${cap} கோரிக்கைகளின் வரம்பை அடைந்துவிட்டீர்கள். நாளை மீண்டும் முயற்சிக்கவும்.`;
export const ipLimitMessage = (cap = DEMO_IP_HOURLY_CAP) => `Many people are trying the shared demo from your network. Each network can send ${cap} requests an hour. Please try again in an hour. / உங்கள் நெட்வொர்க்கிலிருந்து ஒரு மணி நேரத்தில் ${cap} கோரிக்கைகள் மட்டுமே அனுப்ப முடியும். ஒரு மணி நேரம் கழித்து மீண்டும் முயற்சிக்கவும்.`;

/** True when this user already made `cap` requests in the last 24 hours. */
export async function overDailyCap(db: any, userId: string, now = new Date(), cap = USER_DAILY_CAP): Promise<boolean> {
  const since = new Date(now.getTime() - 24 * 3_600_000).toISOString();
  const { data } = await db.from("change_requests").select("id").eq("owner_id", userId).gte("created_at", since).limit(cap);
  return (data?.length ?? 0) >= cap;
}

/** True when this network address already made `cap` demo requests in the last hour. `ipHash` is the keyed hash from clientIp.ts, never the address itself. */
export async function overIpCap(db: any, userId: string, ipHash: string, now = new Date(), cap = DEMO_IP_HOURLY_CAP): Promise<boolean> {
  const since = new Date(now.getTime() - 3_600_000).toISOString();
  const { data } = await db.from("change_requests").select("id").eq("owner_id", userId).eq("client_ip_hash", ipHash).gte("created_at", since).limit(cap);
  return (data?.length ?? 0) >= cap;
}
