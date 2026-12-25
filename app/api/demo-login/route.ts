import { NextResponse } from "next/server";
import { defaultStorageKey } from "@aws-amplifygen3/auth-js";
import { json, sameOrigin } from "../../../lib/http";
import { DEMO_EMAIL } from "../../../lib/limits";
import { signInDemo, jarCookies, jarCookieNames, COOKIE_MAX_AGE } from "../../../lib/demoSession";

// "Try the live demo": signs in as demo@example.com on the server. The password is the DEMO_PASSWORD secret; the browser never sees it.
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Bad origin." }, 403);
  const password = process.env.DEMO_PASSWORD;
  if (!password) { console.error("demo login: DEMO_PASSWORD is not set"); return json({ error: "The live demo is not available right now." }, 503); }

  const r = await signInDemo({ backendUrl: process.env.AMPLIFY_BACKEND_URL!, publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, email: DEMO_EMAIL, password });
  if ("error" in r) { console.error("demo login failed:", r.error); return json({ error: "The live demo is not available right now." }, 502); }

  const secure = (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "")) === "https";
  const storageKey = defaultStorageKey(new URL(process.env.AMPLIFY_BACKEND_URL!).hostname);   // the same key the browser client and createServerAuth use
  const res = NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  for (const n of jarCookieNames(secure, storageKey)) res.cookies.delete({ name: n, path: "/" });   // drop any older session first
  for (const c of jarCookies(r.jar, secure, storageKey)) res.cookies.set(c.name, c.value, { path: "/", secure, sameSite: "lax", httpOnly: false, maxAge: COOKIE_MAX_AGE });   // not HttpOnly: the browser client reads it, like its own jar
  return res;
}
