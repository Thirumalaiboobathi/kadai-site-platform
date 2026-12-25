// Server-side sign-in for the public demo account. The password lives only in the DEMO_PASSWORD secret (server runtime), never in the client or the repo.
// The browser client keeps its session as a "jar" in a first-party cookie (sessionStore: "cookie"; format documented in @aws-amplifygen3/auth-js):
//   name  __Host-<storageKey>.session  (plain <storageKey>.session on http), value base64url(JSON { cookieName: { value, expires } }), split in 3000-character chunks.
//   <storageKey> is auth-js's defaultStorageKey(backend hostname), which the route passes in.
// No imports on purpose: runs under `node --test` as well as in Next.

const MAX_AGE_S = 400 * 24 * 3600;
const CHUNK = 3000;

export type Jar = Record<string, { value: string; expires?: number }>;
export type Cookie = { name: string; value: string };

/** The jar the backend's `X-AmplifyGen3-Set-Session` header (a JSON array of Set-Cookie lines) describes. null when it holds no live session. */
export function jarFromSetSession(header: string | null, now = Date.now()): Jar | null {
  if (!header) return null;
  let lines: unknown;
  try { lines = JSON.parse(header); } catch { return null; }
  if (!Array.isArray(lines)) return null;
  const jar: Jar = {};
  for (const line of lines) {
    if (typeof line !== "string") continue;
    const [pair, ...attrs] = line.split(";");
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim(), value = pair.slice(eq + 1).trim();
    let expires: number | undefined;
    for (const a of attrs) {
      const [k, ...r] = a.split("="); const key = k.trim().toLowerCase(), v = r.join("=").trim();
      if (key === "max-age" && Number.isFinite(Number(v))) expires = now + Number(v) * 1000;
      else if (key === "expires" && expires === undefined && Number.isFinite(Date.parse(v))) expires = Date.parse(v);
    }
    if (value === "" || (expires !== undefined && expires <= now)) { delete jar[name]; continue; }   // a stale variant the backend clears
    jar[name] = { value, ...(expires !== undefined && { expires }) };
  }
  return Object.keys(jar).some((n) => n.endsWith("session_token")) ? jar : null;
}

const b64url = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** The cookies that make the browser client (and createServerAuth) see this jar as the signed-in session. */
export function jarCookies(jar: Jar, secure: boolean, storageKey: string): Cookie[] {
  const name = (secure ? "__Host-" : "") + `${storageKey}.session`;
  const enc = b64url(JSON.stringify(jar));
  if (enc.length <= CHUNK) return [{ name, value: enc }];
  const out: Cookie[] = [];
  for (let i = 0, n = 0; i < enc.length; i += CHUNK, n++) out.push({ name: `${name}.${n}`, value: enc.slice(i, i + CHUNK) });
  return out;
}
export const jarCookieNames = (secure: boolean, storageKey: string, chunks = 10) => { const n = (secure ? "__Host-" : "") + `${storageKey}.session`; return [n, ...Array.from({ length: chunks }, (_, i) => `${n}.${i}`)]; };
export const COOKIE_MAX_AGE = MAX_AGE_S;

/** Sign in as the demo user on the backend, in token mode (the same mode the browser client uses). Returns the jar, or an error code (never the password). */
export async function signInDemo(opts: { backendUrl: string; publishableKey: string; email: string; password: string; fetchImpl?: typeof fetch }): Promise<{ jar: Jar } | { error: string }> {
  const f = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f(`${opts.backendUrl}/auth/sign-in/email`, {
      method: "POST",
      headers: { apikey: opts.publishableKey, "content-type": "application/json", origin: new URL(opts.backendUrl).origin, "X-AmplifyGen3-Session": "" },
      body: JSON.stringify({ email: opts.email, password: opts.password }),
      cache: "no-store",
    });
  } catch { return { error: "UNREACHABLE" }; }
  if (!res.ok) return { error: String((await res.json().catch(() => ({}))).code ?? res.status) };
  const jar = jarFromSetSession(res.headers.get("X-AmplifyGen3-Set-Session"));
  return jar ? { jar } : { error: "NO_SESSION" };
}
