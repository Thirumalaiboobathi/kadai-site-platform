// Per-shop daily request cap (a shop = one website, however many logins use it). No imports on purpose.

export const DAILY_CAP = 40;

/** The cap in force: DAILY_CAP, unless the DAILY_CAP environment variable holds a whole number from 1 to 1000 (used to test the limit without 40 junk rows). */
export function capFor(env: Record<string, string | undefined> = {}): number {
  const n = Number((env.DAILY_CAP ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : DAILY_CAP;
}
export const limitMessage = (cap: number) => `You have reached today's limit of ${cap} requests for this shop. Please try again tomorrow. / இன்றைய ${cap} கோரிக்கைகளின் வரம்பை அடைந்துவிட்டீர்கள். நாளை மீண்டும் முயற்சிக்கவும்.`;
export const LIMIT_MESSAGE = limitMessage(DAILY_CAP);

/** True when the shop already made `cap` requests in the last 24 hours. */
export async function overDailyCap(db: any, shopId: string, now = new Date(), cap = DAILY_CAP): Promise<boolean> {
  const since = new Date(now.getTime() - 24 * 3_600_000).toISOString();
  const { data } = await db.from("change_requests").select("id").eq("shop_id", shopId).gte("created_at", since).limit(cap);
  return (data?.length ?? 0) >= cap;
}
