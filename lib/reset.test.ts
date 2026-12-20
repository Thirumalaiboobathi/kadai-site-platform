import test from "node:test";
import assert from "node:assert/strict";
import { runReset, LAZY_QUIET_MIN } from "./reset.ts";
import { fakeDb } from "./fakedb.ts";

const NOW = new Date("2026-12-20T22:00:00Z");   // 3:30 AM IST on the 21st
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const demo = (extra = {}) => ({ id: "s1", name: "Selvi Silks", owner_id: "selvi", github_repo: "o/shop", is_demo: true, last_reset_at: null, ...extra });
const deps = (changed = true) => { const calls: string[] = []; return { calls, resetToSeed: async (r: string) => { calls.push(r); return { changed, files: changed ? 2 : 0 }; } }; };
const mkApproved = () => ({ id: "c1", shop_id: "s1", owner_id: "judge", status: "approved", created_at: ago(600), merged_at: ago(590), rolled_back_at: null });

test("reset puts the shop back, marks approved changes as reset, writes a history row for the owner and each member", async () => {
  const db = fakeDb({ shops: [demo()], change_requests: [mkApproved(), { id: "c2", shop_id: "s1", owner_id: "selvi", status: "rolled_back", undo_warning: "x", created_at: ago(700) }], shop_members: [{ shop_id: "s1", user_id: "judge" }], change_history: [] });
  const d = deps(); const out = await runReset({ db, deps: d, now: NOW });
  assert.deepEqual(out, [{ shop: "Selvi Silks", outcome: "reset", files: 2 }]); assert.deepEqual(d.calls, ["o/shop"]);
  assert.equal(db.tables.change_requests[0].status, "reset"); assert.equal(db.tables.change_requests[1].undo_warning, null);
  assert.equal(db.tables.shops[0].last_reset_at, NOW.toISOString());
  assert.deepEqual(db.tables.change_history.map((h: any) => [h.owner_id, h.kind]).sort(), [["judge", "reset"], ["selvi", "reset"]]);
});
test("a shop that is not flagged is_demo is never reset", async () => {
  const d = deps(); const out = await runReset({ db: fakeDb({ shops: [demo({ is_demo: false })], change_requests: [], shop_members: [], change_history: [] }), deps: d, now: NOW });
  assert.deepEqual(out, []); assert.deepEqual(d.calls, []);
});
test("someone used the demo in the last hour: skipped, nothing touched", async () => {
  const db = fakeDb({ shops: [demo()], change_requests: [{ ...mkApproved(), created_at: ago(30), merged_at: ago(25) }], shop_members: [], change_history: [] });
  const d = deps(); const out = await runReset({ db, deps: d, now: NOW });
  assert.equal(out[0].outcome, "busy"); assert.deepEqual(d.calls, []); assert.equal(db.tables.change_requests[0].status, "approved");
});
test("a change still waiting for approval blocks the reset", async () => {
  const db = fakeDb({ shops: [demo()], change_requests: [{ id: "c9", shop_id: "s1", owner_id: "judge", status: "preview_ready", created_at: ago(300) }], shop_members: [], change_history: [] });
  assert.equal((await runReset({ db, deps: deps(), now: NOW }))[0].outcome, "busy");
});
test("already reset in the last 20 hours: skipped (the 4:30 and 5:30 retries do nothing)", async () => {
  const db = fakeDb({ shops: [demo({ last_reset_at: ago(60) })], change_requests: [], shop_members: [], change_history: [] });
  const d = deps(); assert.equal((await runReset({ db, deps: d, now: NOW }))[0].outcome, "done_recently"); assert.deepEqual(d.calls, []);
});
test("content already equals the seed: nothing merged, no history, but the day is marked done", async () => {
  const db = fakeDb({ shops: [demo()], change_requests: [mkApproved()], shop_members: [], change_history: [] });
  const out = await runReset({ db, deps: deps(false), now: NOW });
  assert.equal(out[0].outcome, "already_clean"); assert.equal(db.tables.change_history.length, 0); assert.equal(db.tables.change_requests[0].status, "approved"); assert.ok(db.tables.shops[0].last_reset_at);
});
test("GitHub fails: reported as error, shop is not marked reset (the next attempt retries)", async () => {
  const db = fakeDb({ shops: [demo()], change_requests: [mkApproved()], shop_members: [], change_history: [] });
  const out = await runReset({ db, deps: { resetToSeed: async () => { throw new Error("github down"); } }, now: NOW });
  assert.equal(out[0].outcome, "error"); assert.equal(db.tables.shops[0].last_reset_at, null); assert.equal(db.tables.change_requests[0].status, "approved");
});
test("force skips the quiet-hour and once-a-day guards (manual run)", async () => {
  const db = fakeDb({ shops: [demo({ last_reset_at: ago(10) })], change_requests: [{ ...mkApproved(), created_at: ago(5) }], shop_members: [], change_history: [] });
  assert.equal((await runReset({ db, deps: deps(), now: NOW, force: true }))[0].outcome, "reset");
});

// Lazy mode (what POST /api/change uses): 2 quiet hours, no once-a-day limit, only the asked shop.
const lazy = { quietMin: LAZY_QUIET_MIN, onceHours: 0 };
test("lazy: quiet for 2+ hours and content differs: the shop is reset first", async () => {
  const db = fakeDb({ shops: [demo(), demo({ id: "s2", name: "Other", github_repo: "o/other" })], change_requests: [{ ...mkApproved(), created_at: ago(200), merged_at: ago(190) }], shop_members: [], change_history: [] });
  const d = deps(); const out = await runReset({ db, deps: d, now: NOW, shopId: "s1", ...lazy });
  assert.deepEqual(out, [{ shop: "Selvi Silks", outcome: "reset", files: 2 }]); assert.deepEqual(d.calls, ["o/shop"]);
});
test("lazy: activity 90 minutes ago is not quiet enough, nothing is touched", async () => {
  const db = fakeDb({ shops: [demo()], change_requests: [{ ...mkApproved(), created_at: ago(95), merged_at: ago(90) }], shop_members: [], change_history: [] });
  const d = deps(); assert.equal((await runReset({ db, deps: d, now: NOW, shopId: "s1", ...lazy }))[0].outcome, "busy"); assert.deepEqual(d.calls, []);
});
test("lazy: an open change blocks it even when it is old", async () => {
  const db = fakeDb({ shops: [demo()], change_requests: [{ id: "c9", shop_id: "s1", owner_id: "judge", status: "preview_ready", created_at: ago(900) }], shop_members: [], change_history: [] });
  assert.equal((await runReset({ db, deps: deps(), now: NOW, shopId: "s1", ...lazy }))[0].outcome, "busy");
});
test("lazy: content already equals the seed, so nothing is merged; a reset earlier today does not stop a later one", async () => {
  const db = fakeDb({ shops: [demo({ last_reset_at: ago(150) })], change_requests: [], shop_members: [], change_history: [] });
  const d = deps(false); const out = await runReset({ db, deps: d, now: NOW, shopId: "s1", ...lazy });
  assert.equal(out[0].outcome, "already_clean"); assert.equal(d.calls.length, 1); assert.equal(db.tables.change_history.length, 0);
});
