import { NextResponse } from "next/server";
import { currentUser, adminDb } from "./backend";

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

/** CSRF guard for cookie-authenticated POSTs: the Origin header must be this site. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

/** Signed-in owner + their shop, or a ready-made error response. Every query after this is scoped to user.id. */
export async function ownerAndShop() {
  const user = await currentUser();
  if (!user) return { error: json({ error: "Please sign in." }, 401) } as const;
  const db = adminDb();
  let { data: shop } = await db.from("shops").select("*").eq("owner_id", user.id).maybeSingle();
  if (!shop) {   // not an owner: a member of someone's shop (the demo judge login)
    const { data: m } = await db.from("shop_members").select("shop_id").eq("user_id", user.id).limit(1).maybeSingle();
    if (m) shop = (await db.from("shops").select("*").eq("id", m.shop_id).maybeSingle()).data;
  }
  if (!shop) return { error: json({ error: "No shop is set up for this account." }, 404) } as const;
  return { user, db, shop } as const;
}

export function todayIST(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());   // yyyy-mm-dd
}

/** Plain-language history row for the owner. */
export async function history(db: any, shop: { id: string }, userId: string, crId: string, kind: string, summary: string) {
  await db.from("change_history").insert({ shop_id: shop.id, change_request_id: crId, owner_id: userId, kind, summary: summary.slice(0, 500) });
}
