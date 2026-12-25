import { AmplifyGen3Client, ListDeploymentsForEnvironmentCommand, GetDeploymentCommand, ListAliasesCommand, DeleteAliasCommand } from "@aws-sdk/client-amplifygen3";
import { releaseChange, sweepPreviewUrls, type Alias, type Target } from "./previewUrls";
import { repoState } from "./github";

/**
 * Finds the preview URL Amplify built for a change PR of the shop's site: the PULL_REQUEST alias `pr-<n>` of a SUCCEEDED deployment.
 * (The BRANCH alias is not used: it points at the deployment made when the branch was created, before the change was committed.)
 */
export async function findPreviewUrl(amplifyApp: string, prNumber: number): Promise<{ state: "ready" | "building" | "failed"; url?: string }> {
  const client = new AmplifyGen3Client({ region: process.env.AGENT_REGION ?? "ap-south-1" });
  const list = await client.send(new ListDeploymentsForEnvironmentCommand({ AppName: amplifyApp, EnvironmentName: "preview" }));
  const recent = (list.Deployments ?? []).slice(0, 8);
  for (const d of recent) {
    const dep = await client.send(new GetDeploymentCommand({ AppName: amplifyApp, EnvironmentName: "preview", DeploymentId: d.DeploymentId }));
    const alias = (dep.Aliases ?? []).find((a) => a.Type === "PULL_REQUEST" && a.AliasName === `pr-${prNumber}`);
    if (!alias) continue;
    if (dep.Status === "SUCCEEDED" && alias.Url) return { state: "ready", url: alias.Url };
    if (dep.Status === "FAILED") return { state: "failed" };
  }
  return { state: "building" };   // no matching deployment yet, or still building
}

// ---- preview URL housekeeping (see previewUrls.ts): the shop's preview environment serves at most 48 PR + branch URLs ----
const amplify = () => new AmplifyGen3Client({ region: process.env.AGENT_REGION ?? "ap-south-1" });
async function listAliases(app: string): Promise<Alias[]> {
  const c = amplify(); const out: Alias[] = []; let next: string | undefined;
  do {
    const r = await c.send(new ListAliasesCommand({ AppName: app, EnvironmentName: "preview", NextToken: next, MaxResults: 50 }));
    for (const a of r.Aliases ?? []) out.push({ name: a.AliasName!, type: a.Type!, createdAt: a.CreatedAt });
    next = r.NextToken;
  } while (next);
  return out;
}
const deleteAlias = (app: string, name: string) => amplify().send(new DeleteAliasCommand({ AppName: app, EnvironmentName: "preview", AliasName: name }));
const urlDeps = { listAliases, deleteAlias };

/** A change ended (live, cancelled, expired, rejected, undone): free its preview URLs. Never throws. */
export const releasePreview = (app: string, targets: Target | Target[]) => releaseChange(urlDeps, app, targets).catch((e) => { console.error("releasePreview failed", e); return [] as string[]; });
/** Dashboard safety sweep: above 30 URLs, delete the oldest closed ones. Never throws. */
export const sweepPreview = (app: string, repo: string, above?: number) => sweepPreviewUrls({ ...urlDeps, repoState }, app, repo, above).catch((e) => { console.error("sweepPreview failed", e); return { total: -1, deleted: [] as string[] }; });
