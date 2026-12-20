import { AmplifyGen3Client, GetAliasCommand, GetDeploymentCommand, ListDeploymentsForEnvironmentCommand, UpdateAliasRoutingCommand } from "@aws-sdk/client-amplifygen3";

// The shop's production environment on Amplify: which deployment is live, has the merge gone live, and rollback.
const client = () => new AmplifyGen3Client({ region: process.env.AGENT_REGION ?? "ap-south-1" });
const ENV = "production";

/** The deployment the production URL serves right now. */
export async function activeDeploymentId(app: string): Promise<string | null> {
  const a = await client().send(new GetAliasCommand({ AppName: app, EnvironmentName: ENV, AliasName: "production" }));
  const r = (a.RoutingConfig ?? []).find((x) => (x.Weight ?? 0) > 0);
  return r?.DeploymentId ?? null;
}

/** Has the push to main (made at `mergedAt`) finished deploying to production? */
export async function findLive(app: string, mergedAt: Date, prevDeploymentId: string | null): Promise<{ state: "live" | "building" | "failed" }> {
  const c = client();
  const list = await c.send(new ListDeploymentsForEnvironmentCommand({ AppName: app, EnvironmentName: ENV }));
  const since = mergedAt.getTime() - 15_000;
  const newer = (list.Deployments ?? []).filter((d) => d.DeploymentId !== prevDeploymentId && d.CreatedAt && d.CreatedAt.getTime() >= since);
  if (!newer.length) return { state: "building" };
  const active = await activeDeploymentId(app);
  if (newer.some((d) => d.DeploymentId === active && d.Status === "SUCCEEDED")) return { state: "live" };
  if (newer.every((d) => d.Status === "FAILED")) return { state: "failed" };
  return { state: "building" };
}

/** Undo step 1: point the production URL back at the deployment that was live before the change. Nothing is rebuilt. */
export async function rollbackTo(app: string, deploymentId: string): Promise<{ changed: boolean }> {
  const c = client();
  const dep = await c.send(new GetDeploymentCommand({ AppName: app, EnvironmentName: ENV, DeploymentId: deploymentId }));
  if (dep.Status !== "SUCCEEDED") throw new Error(`earlier deployment ${deploymentId} is ${dep.Status}`);
  if ((await activeDeploymentId(app)) === deploymentId) return { changed: false };   // already rolled back
  await c.send(new UpdateAliasRoutingCommand({ AppName: app, EnvironmentName: ENV, AliasName: "production", RoutingConfig: [{ DeploymentId: deploymentId, Weight: 100 }] }));
  return { changed: true };
}
