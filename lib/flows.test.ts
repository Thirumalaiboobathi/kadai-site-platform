import test from "node:test";
import assert from "node:assert/strict";
import { runApprove, runUndo, publishingDisabled, PREVIEW_MODE_MESSAGE } from "./flows.ts";

// minimal in-memory stand-in for the data client: from().select/update/insert().eq().order().limit().single()
function fakeDb(tables: Record<string, any[]>) {
  return {
    tables,
    from(name: string) {
      const rows = tables[name];
      let op: "select" | "update" | "insert" = "select"; let patch: any = null; const f: [string, any][] = []; let ord: [string, boolean] | null = null; let lim = Infinity; let ins: any = null;
      const run = () => {
        if (op === "insert") { rows.push({ id: `${name}-${rows.length + 1}`, ...ins }); return [ins]; }
        let m = rows.filter((r) => f.every(([c, v]) => r[c] === v));
        if (ord) m = [...m].sort((a, b) => (a[ord![0]] < b[ord![0]] ? 1 : -1) * (ord![1] ? -1 : 1));
        m = m.slice(0, lim);
        if (op === "update") m.forEach((r) => Object.assign(r, patch));
        return m.map((r) => ({ ...r }));
      };
      const b: any = {
        select: () => b, update: (p: any) => { op = "update"; patch = p; return b; }, insert: (r: any) => { op = "insert"; ins = r; return b; },
        eq: (c: string, v: any) => { f.push([c, v]); return b; }, order: (c: string, o: any) => { ord = [c, !!o?.ascending]; return b; }, limit: (n: number) => { lim = n; return b; },
        single: async () => ({ data: run()[0] ?? null }), maybeSingle: async () => ({ data: run()[0] ?? null }),
        then: (res: any, rej: any) => Promise.resolve({ data: run() }).then(res, rej),
      };
      return b;
    },
  };
}
const shop = { id: "s1", github_repo: "o/shop", amplify_app: "shop-app" };
const user = { id: "u1" };
const base = { shop_id: "s1", owner_id: "u1", request_text: "add offer", branch: "kadai/x", pr_number: 7 };
const okDeps = () => {
  const calls: string[] = [];
  return { calls, mergePr: async () => { calls.push("merge"); return { sha: "M1", already: false }; }, deleteBranch: async () => { calls.push("delbranch"); },
    activeDeploymentId: async () => "dep-old", rollbackTo: async () => { calls.push("rollback"); return { changed: true }; }, revertOnMain: async () => { calls.push("revert"); return { sha: "R1" }; } };
};
const hist = (db: any) => db.tables.change_history.map((h: any) => h.kind);

test("approve works and records previous deployment", async () => {
  const db = fakeDb({ change_requests: [{ id: "c1", ...base, status: "preview_ready" }], change_history: [] });
  const d = okDeps(); const r = await runApprove({ db, deps: d, user, shop, id: "c1" });
  assert.equal(r.status, 200); assert.equal(db.tables.change_requests[0].status, "approved");
  assert.equal(db.tables.change_requests[0].prev_deployment_id, "dep-old"); assert.deepEqual(d.calls, ["merge", "delbranch"]);
});
test("approve twice merges once (double click)", async () => {
  const db = fakeDb({ change_requests: [{ id: "c1", ...base, status: "preview_ready" }], change_history: [] });
  const d = okDeps(); await runApprove({ db, deps: d, user, shop, id: "c1" }); const r2 = await runApprove({ db, deps: d, user, shop, id: "c1" });
  assert.equal(r2.body.already, true); assert.equal(d.calls.filter((c) => c === "merge").length, 1);
});
test("approve: another owner's change is not found", async () => {
  const db = fakeDb({ change_requests: [{ id: "c1", ...base, owner_id: "someone-else", status: "preview_ready" }], change_history: [] });
  const d = okDeps(); const r = await runApprove({ db, deps: d, user, shop, id: "c1" });
  assert.equal(r.status, 404); assert.deepEqual(d.calls, []);
});
test("approve: wrong status is refused, nothing merged", async () => {
  const db = fakeDb({ change_requests: [{ id: "c1", ...base, status: "building" }], change_history: [] });
  const d = okDeps(); const r = await runApprove({ db, deps: d, user, shop, id: "c1" });
  assert.equal(r.status, 409); assert.deepEqual(d.calls, []);
});
test("MERGE FAILED (GitHub error): back to preview_ready with a retry message", async () => {
  const db = fakeDb({ change_requests: [{ id: "c1", ...base, status: "preview_ready" }], change_history: [] });
  const d = { ...okDeps(), mergePr: async () => { throw Object.assign(new Error("boom"), { status: 502 }); } };
  const r = await runApprove({ db, deps: d, user, shop, id: "c1" });
  const row = db.tables.change_requests[0];
  assert.equal(r.status, 200); assert.equal(row.status, "preview_ready"); assert.equal(row.error_code, "merge_failed"); assert.match(row.error, /tap Approve again/);
  assert.deepEqual(hist(db), ["failed"]);
});
test("MERGE FAILED (not mergeable, 405): failed with 'send your request again'", async () => {
  const db = fakeDb({ change_requests: [{ id: "c1", ...base, status: "preview_ready" }], change_history: [] });
  const d = { ...okDeps(), mergePr: async () => { throw Object.assign(new Error("conflict"), { status: 405 }); } };
  await runApprove({ db, deps: d, user, shop, id: "c1" });
  const row = db.tables.change_requests[0];
  assert.equal(row.status, "failed"); assert.equal(row.error_code, "merge_conflict"); assert.match(row.error, /send your request again/);
});

const approved = (extra: any = {}) => ({ id: "c1", ...base, status: "approved", live_at: "t", merged_at: "2026-12-20T10:00:00Z", merge_sha: "M1", prev_deployment_id: "dep-old", ...extra });
test("undo works: rollback then revert, rolled_back, no warning", async () => {
  const db = fakeDb({ change_requests: [approved()], change_history: [] });
  const d = okDeps(); const r = await runUndo({ db, deps: d, user, shop, id: "c1" });
  const row = db.tables.change_requests[0];
  assert.equal(r.status, 200); assert.equal(row.status, "rolled_back"); assert.equal(row.undo_warning, null); assert.deepEqual(d.calls, ["rollback", "revert"]);
});
test("ROLLBACK FAILED: still approved, no revert attempted, retry message", async () => {
  const db = fakeDb({ change_requests: [approved()], change_history: [] });
  const d = { ...okDeps(), rollbackTo: async () => { throw new Error("amplify down"); } };
  await runUndo({ db, deps: d, user, shop, id: "c1" });
  const row = db.tables.change_requests[0];
  assert.equal(row.status, "approved"); assert.equal(row.error_code, "rollback_failed"); assert.match(row.error, /tap Undo again/);
  assert.equal(d.calls.includes("revert"), false); assert.deepEqual(hist(db), ["failed"]);
});
test("REVERT AFTER ROLLBACK FAILED: rolled_back with a warning, logged; 'Finish undo' completes it", async () => {
  const db = fakeDb({ change_requests: [approved()], change_history: [] });
  let fail = true;
  const d = { ...okDeps(), revertOnMain: async () => { if (fail) throw new Error("github down"); return { sha: "R1" }; } };
  await runUndo({ db, deps: d, user, shop, id: "c1" });
  let row = db.tables.change_requests[0];
  assert.equal(row.status, "rolled_back"); assert.equal(row.error_code, "revert_failed"); assert.match(row.undo_warning, /Finish undo/);
  assert.deepEqual(hist(db), ["undone", "warning"]);
  fail = false;                                   // owner taps "Finish undo": only step 2 runs again
  await runUndo({ db, deps: d, user, shop, id: "c1" });
  row = db.tables.change_requests[0];
  assert.equal(row.undo_warning, null); assert.equal(d.calls.filter((c) => c === "rollback").length, 1); assert.deepEqual(hist(db), ["undone", "warning", "undone"]);
});
test("undo: only the latest approved change, and only once live", async () => {
  const db = fakeDb({ change_requests: [approved(), approved({ id: "c2", merged_at: "2026-12-21T10:00:00Z" }), approved({ id: "c3", live_at: null })], change_history: [] });
  const d = okDeps();
  assert.equal((await runUndo({ db, deps: d, user, shop, id: "c1" })).status, 409);
  assert.equal((await runUndo({ db, deps: d, user, shop, id: "c3" })).status, 409);
  assert.deepEqual(d.calls, []);
});
test("preview environment blocks publishing", () => {
  assert.equal(publishingDisabled({ AMPLIFY_ENVIRONMENT_NAME: "preview" }), true);
  assert.equal(publishingDisabled({ PUBLISHING_DISABLED: "true" }), true);
  assert.equal(publishingDisabled({ AMPLIFY_ENVIRONMENT_NAME: "production" }), false);
  assert.equal(PREVIEW_MODE_MESSAGE, "Preview mode: publishing is disabled");
});

// ---- preview URLs are freed when a change ends ----
test("approve frees the change's preview URL and branch URL", async () => {
  const db = fakeDb({ change_requests: [{ id: "c1", ...base, status: "preview_ready" }], change_history: [] });
  const released: any[] = []; const d = { ...okDeps(), releasePreview: async (app: string, t: any) => { released.push([app, t]); } };
  await runApprove({ db, deps: d, user, shop, id: "c1" });
  assert.deepEqual(released, [["shop-app", { pr: 7, branch: "kadai/x" }]]);
});
test("approve still succeeds when freeing the URLs fails", async () => {
  const db = fakeDb({ change_requests: [{ id: "c1", ...base, status: "preview_ready" }], change_history: [] });
  const d = { ...okDeps(), releasePreview: async () => { throw new Error("amplify down"); } };
  const r = await runApprove({ db, deps: d, user, shop, id: "c1" }); assert.equal(r.status, 200); assert.equal(db.tables.change_requests[0].status, "approved");
});
test("a failed merge keeps the preview URL (the change is still open)", async () => {
  const db = fakeDb({ change_requests: [{ id: "c1", ...base, status: "preview_ready" }], change_history: [] });
  const released: any[] = []; const d = { ...okDeps(), mergePr: async () => { throw new Error("boom"); }, releasePreview: async (_a: string, t: any) => { released.push(t); } };
  await runApprove({ db, deps: d, user, shop, id: "c1" }); assert.deepEqual(released, []);
});
test("undo frees the change's URLs and the undo PR's URLs once it is saved", async () => {
  const db = fakeDb({ change_requests: [{ id: "c1", ...base, status: "approved", live_at: "2026-12-25T10:00:00Z", merged_at: "2026-12-25T09:59:00Z", merge_sha: "M1", prev_deployment_id: "dep-old" }], change_history: [] });
  const released: any[] = []; const d = { ...okDeps(), revertOnMain: async () => ({ sha: "R1", pr: 9 }), releasePreview: async (_a: string, t: any) => { released.push(t); } };
  const r = await runUndo({ db, deps: d, user, shop, id: "c1" });
  assert.equal(r.status, 200); assert.deepEqual(released, [[{ pr: 7, branch: "kadai/x" }, { pr: 9, branch: "kadai/undo-7" }]]);
});
test("undo whose step 2 fails does not free URLs yet", async () => {
  const db = fakeDb({ change_requests: [{ id: "c1", ...base, status: "approved", live_at: "2026-12-25T10:00:00Z", merged_at: "2026-12-25T09:59:00Z", merge_sha: "M1", prev_deployment_id: "dep-old" }], change_history: [] });
  const released: any[] = []; const d = { ...okDeps(), revertOnMain: async () => { throw new Error("github"); }, releasePreview: async (_a: string, t: any) => { released.push(t); } };
  await runUndo({ db, deps: d, user, shop, id: "c1" }); assert.deepEqual(released, []);
});
