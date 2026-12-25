import test from "node:test";
import assert from "node:assert/strict";
import { overDailyCap, overIpCap, capFor, isDemoUser, limitMessage, ipLimitMessage, DEMO_DAILY_CAP, USER_DAILY_CAP, DEMO_IP_HOURLY_CAP } from "./limits.ts";
import { clientIp, ipHash } from "./clientIp.ts";
import { fakeDb } from "./fakedb.ts";

const NOW = new Date("2026-12-25T12:00:00Z");
const rows = (n: number, owner: string, hoursAgo: number, ip?: string) => Array.from({ length: n }, (_, i) => ({ id: `${owner}-${hoursAgo}-${ip}-${i}`, shop_id: "shop", owner_id: owner, client_ip_hash: ip ?? null, created_at: new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString() }));

test("caps: demo 20, everyone else 40", () => {
  assert.equal(DEMO_DAILY_CAP, 20); assert.equal(USER_DAILY_CAP, 40); assert.equal(DEMO_IP_HOURLY_CAP, 5);
  assert.equal(capFor("demo@example.com"), 20); assert.equal(capFor(" Demo@Example.com "), 20);
  for (const e of ["selvi@example.com", "judge@example.com", "x@y.com", "", null, undefined]) assert.equal(capFor(e), 40);
  assert.equal(isDemoUser("demo@example.com"), true); assert.equal(isDemoUser("demo@example.com.evil"), false);
});
test("demo: 19 allowed, 20 blocked", async () => {
  assert.equal(await overDailyCap(fakeDb({ change_requests: rows(19, "demo", 1) }), "demo", NOW, 20), false);
  assert.equal(await overDailyCap(fakeDb({ change_requests: rows(20, "demo", 1) }), "demo", NOW, 20), true);
});
test("user: 39 allowed, 40 blocked", async () => {
  assert.equal(await overDailyCap(fakeDb({ change_requests: rows(39, "selvi", 1) }), "selvi", NOW), false);
  assert.equal(await overDailyCap(fakeDb({ change_requests: rows(40, "selvi", 1) }), "selvi", NOW), true);
});
test("the daily cap is per user: Selvi's 40 do not block the judge, and the demo's 20 do not block Selvi", async () => {
  const db = fakeDb({ change_requests: [...rows(40, "selvi", 1), ...rows(20, "demo", 1), ...rows(3, "judge", 1)] });
  assert.equal(await overDailyCap(db, "judge", NOW), false);
  assert.equal(await overDailyCap(db, "demo", NOW, 20), true);
  assert.equal(await overDailyCap(db, "selvi", NOW), true);
});
test("requests older than 24 hours do not count", async () => assert.equal(await overDailyCap(fakeDb({ change_requests: [...rows(30, "demo", 25), ...rows(10, "demo", 2)] }), "demo", NOW, 20), false));
test("per-IP: 4 an hour allowed, 5 blocked, other IPs and older rows ignored", async () => {
  assert.equal(await overIpCap(fakeDb({ change_requests: rows(4, "demo", 0.5, "ipA") }), "demo", "ipA", NOW), false);
  assert.equal(await overIpCap(fakeDb({ change_requests: rows(5, "demo", 0.5, "ipA") }), "demo", "ipA", NOW), true);
  assert.equal(await overIpCap(fakeDb({ change_requests: rows(5, "demo", 0.5, "ipA") }), "demo", "ipB", NOW), false);
  assert.equal(await overIpCap(fakeDb({ change_requests: [...rows(5, "demo", 2, "ipA"), ...rows(2, "demo", 0.2, "ipA")] }), "demo", "ipA", NOW), false);
});
test("messages are English + Tamil and name the number", () => {
  assert.match(limitMessage(20), /limit of 20 requests/); assert.match(limitMessage(20), /[\u0B80-\u0BFF]/);
  assert.match(ipLimitMessage(), /5 requests an hour/); assert.match(ipLimitMessage(), /[\u0B80-\u0BFF]/);
});
test("client ip: CloudFront header first, else the last forwarded entry (the first can be forged)", () => {
  assert.equal(clientIp(new Headers({ "cloudfront-viewer-address": "203.0.113.9:44321", "x-forwarded-for": "1.1.1.1" })), "203.0.113.9");
  assert.equal(clientIp(new Headers({ "cloudfront-viewer-address": "[2001:db8::1]:443" })), "2001:db8::1");
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" })), "203.0.113.9");
  assert.equal(clientIp(new Headers()), "unknown");
});
test("ip hash is stable, keyed and not the address", async () => {
  const a = await ipHash("203.0.113.9", "k1");
  assert.equal(a, await ipHash("203.0.113.9", "k1")); assert.notEqual(a, await ipHash("203.0.113.9", "k2")); assert.notEqual(a, await ipHash("203.0.113.10", "k1"));
  assert.match(a, /^[0-9a-f]{32}$/);
});
