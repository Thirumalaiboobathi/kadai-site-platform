// Per-shop daily request cap (a shop = one website, however many logins use it). No imports on purpose.

export const DAILY_CAP = 40;
export const LIMIT_MESSAGE = "You have reached today's limit of 40 requests for this shop. Please try again tomorrow. / இன்றைய 40 கோரிக்கைகளின் வரம்பை அடைந்துவிட்டீர்கள். நாளை மீண்டும் முயற்சிக்கவும்.";

/** True when the shop already made DAILY_CAP requests in the last 24 hours. */
export async function overDailyCap(db: any, shopId: string, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - 24 * 3_600_000).toISOString();
  const { data } = await db.from("change_requests").select("id").eq("shop_id", shopId).gte("created_at", since).limit(DAILY_CAP);
  return (data?.length ?? 0) >= DAILY_CAP;
}
