import test from "node:test";
import assert from "node:assert/strict";
import { overDailyCap, capFor, limitMessage, DAILY_CAP, LIMIT_MESSAGE } from "./limits.ts";
import { fakeDb } from "./fakedb.ts";

const NOW = new Date("2026-12-20T12:00:00Z");
const rows = (n: number, shop: string, hoursAgo: number) => Array.from({ length: n }, (_, i) => ({ id: `${shop}-${hoursAgo}-${i}`, shop_id: shop, created_at: new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString() }));

test("39 requests today: allowed", async () => assert.equal(await overDailyCap(fakeDb({ change_requests: rows(39, "s1", 1) }), "s1", NOW), false));
test("40 requests today: blocked", async () => assert.equal(await overDailyCap(fakeDb({ change_requests: rows(40, "s1", 1) }), "s1", NOW), true));
test("requests older than 24 hours do not count", async () => assert.equal(await overDailyCap(fakeDb({ change_requests: [...rows(30, "s1", 25), ...rows(10, "s1", 2)] }), "s1", NOW), false));
test("the cap is per shop", async () => assert.equal(await overDailyCap(fakeDb({ change_requests: [...rows(40, "s2", 1), ...rows(3, "s1", 1)] }), "s1", NOW), false));
test("cap is 40 and the message is English + Tamil", () => { assert.equal(DAILY_CAP, 40); assert.match(LIMIT_MESSAGE, /limit of 40/); assert.match(LIMIT_MESSAGE, /[\u0B80-\u0BFF]/); });
test("DAILY_CAP env var changes the cap (whole numbers 1-1000 only); anything else keeps 40", async () => {
  assert.equal(capFor({ DAILY_CAP: "2" }), 2); assert.equal(capFor({}), 40);
  for (const bad of ["0", "-3", "2.5", "abc", "", "5000"]) assert.equal(capFor({ DAILY_CAP: bad }), 40);
  assert.equal(await overDailyCap(fakeDb({ change_requests: rows(2, "s1", 1) }), "s1", NOW, 2), true);
  assert.equal(await overDailyCap(fakeDb({ change_requests: rows(1, "s1", 1) }), "s1", NOW, 2), false);
  assert.match(limitMessage(2), /limit of 2 requests/); assert.match(limitMessage(2), /இன்றைய 2 /);
});
