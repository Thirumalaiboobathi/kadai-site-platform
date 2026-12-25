import test from "node:test";
import assert from "node:assert/strict";
import { jarFromSetSession, jarCookies, signInDemo } from "./demoSession.ts";
const STORAGE_KEY = "backend-auth-token-test";

const NOW = Date.UTC(2026, 11, 25);
const header = JSON.stringify([
  "__Host-amplifygen3.session_token=; Max-Age=0; Path=/",                                       // a stale variant being cleared
  "__Host-amplifygen3.session_token=abc.def; Max-Age=604800; Path=/; HttpOnly; Secure",
  "__Host-amplifygen3.session_data=zzz; Max-Age=300; Path=/",
]);

test("the jar keeps live cookies with absolute expiry and drops cleared ones", () => {
  const jar = jarFromSetSession(header, NOW)!;
  assert.equal(jar["__Host-amplifygen3.session_token"].value, "abc.def");
  assert.equal(jar["__Host-amplifygen3.session_token"].expires, NOW + 604800_000);
  assert.equal(jar["__Host-amplifygen3.session_data"].value, "zzz");
});
test("no session token means no jar", () => {
  assert.equal(jarFromSetSession(null), null); assert.equal(jarFromSetSession("nope"), null); assert.equal(jarFromSetSession("[]"), null);
  assert.equal(jarFromSetSession(JSON.stringify(["x=1; Max-Age=60"]), NOW), null);
});
test("cookie: __Host- name when secure, base64url value that decodes back to the jar", () => {
  const jar = jarFromSetSession(header, NOW)!;
  const [c, ...more] = jarCookies(jar, true, STORAGE_KEY);
  assert.equal(more.length, 0); assert.equal(c.name, `__Host-${STORAGE_KEY}.session`);
  assert.match(c.value, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(JSON.parse(Buffer.from(c.value, "base64url").toString("utf8")), jar);
  assert.equal(jarCookies(jar, false, STORAGE_KEY)[0].name, `${STORAGE_KEY}.session`);
});
test("a big jar is split in chunks that join back", () => {
  const big = { "__Host-amplifygen3.session_token": { value: "x".repeat(5000) } };
  const cs = jarCookies(big, true, STORAGE_KEY);
  assert.ok(cs.length > 1); assert.deepEqual(cs.map((c) => c.name), cs.map((_, i) => `__Host-${STORAGE_KEY}.session.${i}`));
  assert.deepEqual(JSON.parse(Buffer.from(cs.map((c) => c.value).join(""), "base64url").toString("utf8")), big);
});
test("signInDemo sends token mode + origin, never returns the password, and maps failures to codes", async () => {
  let seen: any;
  const ok = await signInDemo({ backendUrl: "https://b.example/x", publishableKey: "pk", email: "demo@example.com", password: "SECRET", fetchImpl: (async (u: any, init: any) => { seen = { u, init }; return new Response("{}", { status: 200, headers: { "X-AmplifyGen3-Set-Session": header } }); }) as any });
  assert.ok("jar" in ok); assert.ok(!JSON.stringify(ok).includes("SECRET"));
  assert.equal(seen.u, "https://b.example/x/auth/sign-in/email"); assert.equal(seen.init.headers.origin, "https://b.example"); assert.equal(seen.init.headers["X-AmplifyGen3-Session"], ""); assert.equal(seen.init.headers.apikey, "pk");
  const bad = await signInDemo({ backendUrl: "https://b.example", publishableKey: "pk", email: "e", password: "p", fetchImpl: (async () => new Response(JSON.stringify({ code: "INVALID_EMAIL_OR_PASSWORD" }), { status: 401 })) as any });
  assert.deepEqual(bad, { error: "INVALID_EMAIL_OR_PASSWORD" });
  const none = await signInDemo({ backendUrl: "https://b.example", publishableKey: "pk", email: "e", password: "p", fetchImpl: (async () => new Response("{}", { status: 200 })) as any });
  assert.deepEqual(none, { error: "NO_SESSION" });
  const down = await signInDemo({ backendUrl: "https://b.example", publishableKey: "pk", email: "e", password: "p", fetchImpl: (async () => { throw new Error("x"); }) as any });
  assert.deepEqual(down, { error: "UNREACHABLE" });
});
