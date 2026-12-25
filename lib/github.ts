// GitHub access for the shop repo. The fine-grained token (this repo only: Contents + Pull requests) lives in the
// Amplify secret GITHUB_TOKEN. The AI agent has NO merge tool: merging happens only here, from the owner's Approve.

export class GhError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function gh(path: string, init: RequestInit & { raw?: boolean } = {}) {
  const token = (process.env.GITHUB_TOKEN ?? "").trim();
  if (!token) throw new GhError(500, "GITHUB_TOKEN is not set");
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`, "x-github-api-version": "2022-11-28", "user-agent": "kadai-site-platform",
      accept: init.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
      ...(init.body ? { "content-type": "application/json" } : {}), ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new GhError(res.status, `GitHub ${init.method ?? "GET"} ${path} -> ${res.status}: ${(await res.text()).slice(0, 200)}`);
  if (res.status === 204) return null;
  return init.raw ? await res.text() : await res.json();
}
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");

export const getPr = (repo: string, n: number) => gh(`/repos/${repo}/pulls/${n}`);
export const closePr = (repo: string, n: number) => gh(`/repos/${repo}/pulls/${n}`, { method: "PATCH", body: JSON.stringify({ state: "closed" }) });
/** Open PR numbers and existing branches of the repo (for the preview URL sweep). Refuses to answer from a truncated page. */
export async function repoState(repo: string): Promise<{ openPrs: Set<number>; branches: Set<string> }> {
  const prs: any[] = await gh(`/repos/${repo}/pulls?state=open&per_page=100`);
  const refs: any[] = await gh(`/repos/${repo}/git/matching-refs/heads?per_page=100`);
  if (prs.length >= 100 || refs.length >= 100) throw new GhError(500, "too many open PRs or branches to read safely");
  return { openPrs: new Set(prs.map((p) => p.number as number)), branches: new Set(refs.map((r) => String(r.ref).replace(/^refs\/heads\//, ""))) };
}
export const deleteBranch = (repo: string, branch: string) => gh(`/repos/${repo}/git/refs/heads/${enc(branch)}`, { method: "DELETE" }).catch(() => null);

/** Squash-merges the PR. Returns the merge commit on main. Safe to repeat: an already merged PR returns its commit. */
export async function mergePr(repo: string, n: number, title: string): Promise<{ sha: string; already: boolean }> {
  const pr = await getPr(repo, n);
  if (pr.merged) return { sha: pr.merge_commit_sha, already: true };
  if (pr.state !== "open") throw new GhError(409, "The change was closed before it was published.");
  const r = await gh(`/repos/${repo}/pulls/${n}/merge`, { method: "PUT", body: JSON.stringify({ merge_method: "squash", commit_title: title.slice(0, 100), sha: pr.head.sha }) });
  return { sha: r.sha, already: false };
}

/** Reads the files the PR changed (before = base, after = head), content/ and theme/ only. */
export async function prFileVersions(repo: string, n: number) {
  const pr = await getPr(repo, n);
  const files: any[] = await gh(`/repos/${repo}/pulls/${n}/files?per_page=100`);
  const out: { path: string; before: string | null; after: string | null }[] = [];
  for (const f of files) {
    if (!/^(content|theme)\//.test(f.filename)) continue;
    const at = (ref: string) => gh(`/repos/${repo}/contents/${enc(f.filename)}?ref=${ref}`, { raw: true }).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    out.push({
      path: f.filename,
      before: f.status === "added" ? null : await at(pr.base.sha),
      after: f.status === "removed" ? null : await at(pr.head.sha),
    });
  }
  return out;
}

/**
 * Undo step 2: put a revert of the approved change on main. main is protected (PR required), so the revert is a
 * commit on a branch that is merged through a PR, exactly like the change itself.
 * Restores every file the change touched to what it was before. Safe to repeat.
 */
export async function revertOnMain(repo: string, mergeSha: string, prNumber: number, title: string): Promise<{ sha: string; pr?: number }> {
  const branch = `kadai/undo-${prNumber}`;
  const open: any[] = await gh(`/repos/${repo}/pulls?state=all&head=${encodeURIComponent(repo.split("/")[0] + ":" + branch)}&per_page=5`);
  let pr = open.find((p) => p.state === "open");
  const done = open.find((p) => p.merged_at);
  if (done) return { sha: done.merge_commit_sha, pr: done.number };

  if (!pr) {
    const merged = await gh(`/repos/${repo}/commits/${mergeSha}`);
    const parent: string = merged.parents[0].sha;
    const main = await gh(`/repos/${repo}/git/ref/heads/main`);
    const head: string = main.object.sha;
    const headCommit = await gh(`/repos/${repo}/git/commits/${head}`);
    const tree: any[] = [];
    for (const f of merged.files as any[]) {
      if (head !== mergeSha) {   // main moved on: only revert files that are still exactly as the change left them
        const now = await gh(`/repos/${repo}/contents/${enc(f.filename)}?ref=${head}`).catch(() => null);
        if ((now?.sha ?? null) !== (f.status === "removed" ? null : f.sha)) throw new GhError(409, `${f.filename} changed after this update`);
      }
      if (f.status === "added") tree.push({ path: f.filename, mode: "100644", type: "blob", sha: null });
      else {
        const old = await gh(`/repos/${repo}/contents/${enc(f.previous_filename ?? f.filename)}?ref=${parent}`);
        tree.push({ path: f.filename, mode: "100644", type: "blob", sha: old.sha });
      }
    }
    if (!tree.length) throw new GhError(409, "Nothing to undo");
    const newTree = await gh(`/repos/${repo}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: headCommit.tree.sha, tree }) });
    const commit = await gh(`/repos/${repo}/git/commits`, { method: "POST", body: JSON.stringify({ message: `Undo: ${title}`.slice(0, 100), tree: newTree.sha, parents: [head] }) });
    await gh(`/repos/${repo}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }) }).catch((e) => { if (e.status !== 422) throw e; });
    pr = await gh(`/repos/${repo}/pulls`, { method: "POST", body: JSON.stringify({ title: `Undo: ${title}`.slice(0, 100), head: branch, base: "main", body: "Undo of an approved change, made from the Kadai Site dashboard." }) });
  }
  const r = await gh(`/repos/${repo}/pulls/${pr.number}/merge`, { method: "PUT", body: JSON.stringify({ merge_method: "squash", commit_title: `Undo: ${title}`.slice(0, 100) }) });
  await deleteBranch(repo, branch);
  return { sha: r.sha, pr: pr.number };
}

/** Marks a PR (e.g. one opened from the preview environment) with a label. Creates the label on first use. */
export async function labelPr(repo: string, n: number, name: string, description: string): Promise<void> {
  await gh(`/repos/${repo}/labels`, { method: "POST", body: JSON.stringify({ name, color: "fbca04", description }) }).catch((e) => { if (e.status !== 422) throw e; });
  await gh(`/repos/${repo}/issues/${n}/labels`, { method: "POST", body: JSON.stringify({ labels: [name] }) });
}

/**
 * Puts content/ and theme/ on main back to the tag `seed`, through a PR (main is protected), the same way as an undo.
 * Returns changed=false (and does nothing) when main already matches the seed. Safe to repeat.
 */
export async function resetToSeed(repo: string, day = new Date().toISOString().slice(0, 10)): Promise<{ changed: boolean; files: number }> {
  const branch = `kadai/reset-${day}`;
  const seed = await gh(`/repos/${repo}/commits/seed`);                 // tag -> commit
  const main = await gh(`/repos/${repo}/git/ref/heads/main`);
  const head: string = main.object.sha;
  const headCommit = await gh(`/repos/${repo}/git/commits/${head}`);
  const managed = (p: string) => /^(content|theme)\//.test(p);
  const list = async (tree: string) => new Map<string, string>(((await gh(`/repos/${repo}/git/trees/${tree}?recursive=1`)).tree as any[])
    .filter((e) => e.type === "blob" && managed(e.path)).map((e) => [e.path as string, e.sha as string]));
  const [want, have] = [await list(seed.commit.tree.sha), await list(headCommit.tree.sha)];
  const tree: any[] = [];
  for (const [path, sha] of want) if (have.get(path) !== sha) tree.push({ path, mode: "100644", type: "blob", sha });
  for (const path of have.keys()) if (!want.has(path)) tree.push({ path, mode: "100644", type: "blob", sha: null });
  if (!tree.length) return { changed: false, files: 0 };

  const open: any[] = await gh(`/repos/${repo}/pulls?state=open&head=${encodeURIComponent(repo.split("/")[0] + ":" + branch)}&per_page=5`);
  let pr = open[0];
  if (!pr) {
    const newTree = await gh(`/repos/${repo}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: headCommit.tree.sha, tree }) });
    const title = "Reset demo shop to its starting content";
    const commit = await gh(`/repos/${repo}/git/commits`, { method: "POST", body: JSON.stringify({ message: title, tree: newTree.sha, parents: [head] }) });
    await gh(`/repos/${repo}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }) })
      .catch(async (e) => { if (e.status !== 422) throw e; await gh(`/repos/${repo}/git/refs/heads/${enc(branch)}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: true }) }); });
    pr = await gh(`/repos/${repo}/pulls`, { method: "POST", body: JSON.stringify({ title, head: branch, base: "main", body: "Nightly reset of the demo shop, made by the Kadai Site platform." }) });
  }
  await gh(`/repos/${repo}/pulls/${pr.number}/merge`, { method: "PUT", body: JSON.stringify({ merge_method: "squash", commit_title: "Reset demo shop to its starting content" }) });
  await deleteBranch(repo, branch);
  return { changed: true, files: tree.length };
}
