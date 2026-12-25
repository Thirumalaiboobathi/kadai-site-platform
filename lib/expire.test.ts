import test from "node:test";
import assert from "node:assert/strict";
import { expireStale, EXPIRED_NOTE } from "./expire.ts";
import { fakeDb } from "./fakedb.ts";

const NOW = new Date("2026-12-20T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const shops = [{ id: "s1", github_repo: "o/shop" }];
const cr = (id: string, status: string, min: number, extra = {}) => ({ id, shop_id: "s1", owner_id: "u1", status, created_at: ago(min), pr_number: 7, branch: `kadai/${id}`, ...extra });
const mocks = () => { const calls: string[] = []; return { calls, closePr: async (r: string, n: number) => { calls.push(`close ${r}#${n}`); }, deleteBranch: async (_r: string, b: string) => { calls.push(`del ${b}`); } }; };

test("a change that waited 16 minutes expires: PR closed, history row, status rejected/expired", async () => {
  const db = fakeDb({ shops, change_requests: [cr("a", "preview_ready", 16)], change_history: [] });
  const d = mocks(); const r = await expireStale({ db, deps: d, now: NOW });
  assert.equal(r.expired, 1);
  assert.equal(db.tables.change_requests[0].status, "rejected"); assert.equal(db.tables.change_requests[0].error_code, "expired");
  assert.deepEqual(d.calls, ["close o/shop#7", "del kadai/a"]);
  assert.equal(db.tables.change_history[0].kind, "expired"); assert.match(db.tables.change_history[0].summary, /Nothing changed — expired/);
});
test("a change younger than 15 minutes is left alone", async () => {
  const db = fakeDb({ shops, change_requests: [cr("a", "preview_ready", 14)], change_history: [] });
  const d = mocks(); assert.equal((await expireStale({ db, deps: d, now: NOW })).expired, 0);
  assert.equal(db.tables.change_requests[0].status, "preview_ready"); assert.deepEqual(d.calls, []);
});
test("a change that is being approved, live, undone or already finished is never expired", async () => {
  const db = fakeDb({ shops, change_requests: ["approving", "approved", "undoing", "rolled_back", "rejected", "failed"].map((s, i) => cr(`x${i}`, s, 120)), change_history: [] });
  const d = mocks(); assert.equal((await expireStale({ db, deps: d, now: NOW })).expired, 0); assert.deepEqual(d.calls, []);
});
test("running the sweep twice expires once (no second PR close, one history row)", async () => {
  const db = fakeDb({ shops, change_requests: [cr("a", "building", 30)], change_history: [] });
  const d = mocks(); await expireStale({ db, deps: d, now: NOW }); await expireStale({ db, deps: d, now: NOW });
  assert.equal(d.calls.length, 2); assert.equal(db.tables.change_history.length, 1);
});
test("one failing PR close does not stop the sweep, the change still expires", async () => {
  const db = fakeDb({ shops, change_requests: [cr("a", "preview_ready", 20), cr("b", "preview_ready", 25, { pr_number: 8, shop_id: "s1" })], change_history: [] });
  const d = { closePr: async () => { throw new Error("github down"); }, deleteBranch: async () => {} };
  const r = await expireStale({ db, deps: d, now: NOW });
  assert.equal(r.expired, 2); assert.equal(db.tables.change_history.length, 2);
});
test("shopId limits the sweep to that shop", async () => {
  const db = fakeDb({ shops: [...shops, { id: "s2", github_repo: "o/other" }], change_requests: [cr("a", "preview_ready", 20), cr("b", "preview_ready", 20, { shop_id: "s2" })], change_history: [] });
  const r = await expireStale({ db, deps: mocks(), now: NOW, shopId: "s2" });
  assert.equal(r.expired, 1); assert.equal(db.tables.change_requests[0].status, "preview_ready"); assert.equal(db.tables.change_requests[1].status, "rejected");
});
test("the expired message is English + Tamil", () => { assert.match(EXPIRED_NOTE, /Nothing changed — expired/); assert.match(EXPIRED_NOTE, /[\u0B80-\u0BFF]/); });

test("an expired change frees its preview URLs, even when closing the PR failed", async () => {
  const db = fakeDb({ shops: [{ id: "s1", github_repo: "o/shop", amplify_app: "shop-app" }], change_requests: [cr("a", "preview_ready", 20)], change_history: [] });
  const freed: any[] = []; const d = { closePr: async () => { throw new Error("github down"); }, deleteBranch: async () => {}, releasePreview: async (app: string, t: any) => { freed.push([app, t]); } };
  await expireStale({ db, deps: d, now: NOW });
  assert.deepEqual(freed, [["shop-app", { pr: 7, branch: "kadai/a" }]]);
});
