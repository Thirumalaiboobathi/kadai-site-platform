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
  const { data: shop } = await db.from("shops").select("*").eq("owner_id", user.id).maybeSingle();
  if (!shop) return { error: json({ error: "No shop is set up for this account." }, 404) } as const;
  return { user, db, shop } as const;
}

export function todayIST(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());   // yyyy-mm-dd
}
