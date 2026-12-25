// Preview URL housekeeping for the shop's Amplify "preview" environment. No imports on purpose: runs under `node --test` as well as in Next.
//
// Amplify serves at most 48 branch + pull-request URLs per environment (BRANCH_LIMIT_EXCEEDED beyond that). Closing a PR takes its URL
// down but does not free the slot, so every finished change must release its own URLs, and a sweep catches whatever slipped through.
// Only PULL_REQUEST and BRANCH aliases are ever deleted, and only ones whose PR is closed / branch is gone. The environment's own URL never.

export const SWEEP_ABOVE = 30;   // dashboard sweep starts when the shop has more than this many PR/branch URLs

export type Alias = { name: string; type: "ENVIRONMENT" | "BRANCH" | "PULL_REQUEST" | string; createdAt?: Date | string | number | null };
export type UrlDeps = {
  listAliases(app: string): Promise<Alias[]>;
  deleteAlias(app: string, name: string): Promise<unknown>;
};
export type RepoState = { openPrs: Set<number>; branches: Set<string> };
export type SweepDeps = UrlDeps & { repoState(repo: string): Promise<RepoState> };
export type Target = { pr?: number | null; branch?: string | null };

/** Amplify names a branch URL "branch-" + the git branch with every run of non-alphanumerics turned into "-" (change/add-x-1 -> branch-change-add-x-1). */
export const branchAliasName = (branch: string) => "branch-" + branch.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, "");
export const prAliasName = (pr: number) => `pr-${pr}`;

const isUrl = (a: Alias) => a.type === "PULL_REQUEST" || a.type === "BRANCH";
const time = (a: Alias) => (a.createdAt ? new Date(a.createdAt).getTime() : 0);

/** A change has ended: delete that PR's preview URL and its branch URL. Never throws; returns the URLs it deleted. */
export async function releaseChange(deps: UrlDeps, app: string, targets: Target | Target[]): Promise<string[]> {
  const names = new Set<string>();
  for (const t of Array.isArray(targets) ? targets : [targets]) {
    if (t.pr) names.add(prAliasName(t.pr));
    if (t.branch) names.add(branchAliasName(t.branch));
  }
  const done: string[] = [];
  for (const name of names) {
    try { await deps.deleteAlias(app, name); done.push(name); }
    catch (e: any) { if (e?.name !== "ResourceNotFoundException" && e?.name !== "NotFoundException") console.error("PREVIEW_URL release failed", app, name, e); }
  }
  return done;
}

/** True when the URL belongs to an open PR or to a branch that still exists. */
export function isOpenAlias(a: Alias, s: RepoState): boolean {
  if (a.type === "PULL_REQUEST") { const n = Number(a.name.replace(/^pr-/, "")); return Number.isFinite(n) && s.openPrs.has(n); }
  if (a.type === "BRANCH") { for (const b of s.branches) if (branchAliasName(b) === a.name) return true; return false; }
  return true;   // anything else (the environment's own URL) is never closed
}

/**
 * Safety sweep: when the environment has more than `above` PR/branch URLs, delete the oldest CLOSED ones until it is back at `above`.
 * Open PRs' URLs and the environment URL are never touched. If GitHub cannot be read, nothing is deleted.
 */
export async function sweepPreviewUrls(deps: SweepDeps, app: string, repo: string, above = SWEEP_ABOVE): Promise<{ total: number; deleted: string[] }> {
  const urls = (await deps.listAliases(app)).filter(isUrl);
  if (urls.length <= above) return { total: urls.length, deleted: [] };
  const state = await deps.repoState(repo);
  const closed = urls.filter((a) => !isOpenAlias(a, state)).sort((a, b) => time(a) - time(b));
  const deleted: string[] = [];
  for (const a of closed) {
    if (urls.length - deleted.length <= above) break;
    try { await deps.deleteAlias(app, a.name); deleted.push(a.name); } catch (e) { console.error("PREVIEW_URL sweep could not delete", app, a.name, e); }
  }
  return { total: urls.length - deleted.length, deleted };
}
