import test from "node:test";
import assert from "node:assert/strict";
import { branchAliasName, releaseChange, sweepPreviewUrls, isOpenAlias, type Alias } from "./previewUrls.ts";

const fake = (aliases: Alias[], state = { openPrs: new Set<number>(), branches: new Set<string>() }) => {
  const live = [...aliases]; const deleted: string[] = [];
  return {
    deleted, live,
    listAliases: async () => [...live],
    deleteAlias: async (_a: string, n: string) => { const i = live.findIndex((x) => x.name === n); if (i < 0) { const e: any = new Error("nope"); e.name = "ResourceNotFoundException"; throw e; } live.splice(i, 1); deleted.push(n); },
    repoState: async () => state,
  };
};
const pr = (n: number, day: number): Alias => ({ name: `pr-${n}`, type: "PULL_REQUEST", createdAt: new Date(2026, 11, day) });
const br = (b: string, day: number): Alias => ({ name: branchAliasName(b), type: "BRANCH", createdAt: new Date(2026, 11, day) });
const env: Alias = { name: "preview", type: "ENVIRONMENT", createdAt: new Date(2026, 11, 1) };

test("branch URL names match what Amplify makes", () => {
  assert.equal(branchAliasName("change/add-pongal-offer-with-20-off-o-1798169596"), "branch-change-add-pongal-offer-with-20-off-o-1798169596");
  assert.equal(branchAliasName("kadai/undo-37"), "branch-kadai-undo-37");
});

test("a change that ended frees its PR URL and its change/* branch URL, and nothing else", async () => {
  const d = fake([pr(7, 1), br("change/add-x-1", 1), pr(8, 2), br("change/add-y-2", 2), env]);
  const out = await releaseChange(d, "app", { pr: 7, branch: "change/add-x-1" });
  assert.deepEqual(out.sort(), ["branch-change-add-x-1", "pr-7"]);
  assert.deepEqual(d.live.map((a) => a.name).sort(), ["branch-change-add-y-2", "pr-8", "preview"]);
});
test("releasing twice, or URLs that never existed, is harmless", async () => {
  const d = fake([pr(7, 1)]);
  assert.deepEqual(await releaseChange(d, "app", { pr: 7, branch: "change/gone" }), ["pr-7"]);
  assert.deepEqual(await releaseChange(d, "app", { pr: 7 }), []);
});
test("a failing delete never throws (the change must still finish)", async () => {
  const d = { listAliases: async () => [], deleteAlias: async () => { throw new Error("amplify down"); } };
  assert.deepEqual(await releaseChange(d, "app", [{ pr: 1, branch: "change/a" }]), []);
});
test("release handles several targets (the change and its undo PR)", async () => {
  const d = fake([pr(7, 1), br("change/a-1", 1), pr(9, 2), br("kadai/undo-7", 2)]);
  const out = await releaseChange(d, "app", [{ pr: 7, branch: "change/a-1" }, { pr: 9, branch: "kadai/undo-7" }]);
  assert.equal(out.length, 4); assert.equal(d.live.length, 0);
});

test("sweep does nothing at or below 30 URLs", async () => {
  const d = fake(Array.from({ length: 30 }, (_, i) => pr(i + 1, 1)));
  const r = await sweepPreviewUrls(d, "app", "o/shop"); assert.deepEqual(r, { total: 30, deleted: [] });
});
test("above 30 it deletes the oldest closed URLs down to 30, keeps open PRs and the environment URL", async () => {
  const urls = [env, ...Array.from({ length: 35 }, (_, i) => pr(i + 1, 2 + (i % 20)))];   // 35 PR URLs, PR 1 and 2 still open
  const d = fake(urls, { openPrs: new Set([1, 2]), branches: new Set() });
  const r = await sweepPreviewUrls(d, "app", "o/shop");
  assert.equal(r.deleted.length, 5); assert.equal(r.total, 30);
  assert.ok(d.live.some((a) => a.name === "preview")); assert.ok(d.live.some((a) => a.name === "pr-1") && d.live.some((a) => a.name === "pr-2"));
  const oldest = urls.filter((a) => a.type === "PULL_REQUEST" && !["pr-1", "pr-2"].includes(a.name)).sort((a, b) => +a.createdAt! - +b.createdAt!).slice(0, 5).map((a) => a.name);
  assert.deepEqual(r.deleted.sort(), oldest.sort());
});
test("a branch URL is kept while its branch exists and deleted once it is gone", () => {
  const s = { openPrs: new Set<number>(), branches: new Set(["change/live-1"]) };
  assert.equal(isOpenAlias(br("change/live-1", 1), s), true); assert.equal(isOpenAlias(br("change/gone-2", 1), s), false);
  assert.equal(isOpenAlias(env, s), true);
});
test("if every URL is open the sweep deletes nothing, even above 30", async () => {
  const d = fake(Array.from({ length: 33 }, (_, i) => pr(i + 1, 1)), { openPrs: new Set(Array.from({ length: 33 }, (_, i) => i + 1)), branches: new Set() });
  assert.deepEqual((await sweepPreviewUrls(d, "app", "o/shop")).deleted, []);
});
test("if GitHub cannot be read the sweep deletes nothing", async () => {
  const d = fake(Array.from({ length: 40 }, (_, i) => pr(i + 1, 1))); d.repoState = async () => { throw new Error("github down"); };
  await assert.rejects(() => sweepPreviewUrls(d, "app", "o/shop")); assert.equal(d.deleted.length, 0);
});
