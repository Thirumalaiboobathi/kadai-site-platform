import { AmplifyGen3Client, ListDeploymentsForEnvironmentCommand, GetDeploymentCommand } from "@aws-sdk/client-amplifygen3";

/** Finds the preview URL Amplify built for a change branch of the shop's site (the BRANCH alias of a SUCCEEDED deployment). */
export async function findPreviewUrl(amplifyApp: string, branch: string): Promise<{ state: "ready" | "building" | "failed"; url?: string }> {
  const client = new AmplifyGen3Client({ region: process.env.AGENT_REGION ?? "ap-south-1" });
  const list = await client.send(new ListDeploymentsForEnvironmentCommand({ AppName: amplifyApp, EnvironmentName: "preview" }));
  const recent = (list.Deployments ?? []).slice(0, 8);
  for (const d of recent) {
    const dep = await client.send(new GetDeploymentCommand({ AppName: amplifyApp, EnvironmentName: "preview", DeploymentId: d.DeploymentId }));
    const alias = (dep.Aliases ?? []).find((a) => a.Type === "BRANCH" && a.AliasName === `branch-${branch}`);
    if (!alias) continue;
    if (dep.Status === "SUCCEEDED" && alias.Url) return { state: "ready", url: alias.Url };
    if (dep.Status === "FAILED") return { state: "failed" };
  }
  return { state: "building" };   // no matching deployment yet, or still building
}
