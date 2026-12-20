import { SignatureV4 } from "@smithy/signature-v4";
import { HttpRequest } from "@smithy/protocol-http";
import { Sha256 } from "@aws-crypto/sha256-js";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import type { Intent } from "./intentSummary";

export type AgentResult = {
  status: "ok" | "blocked" | "no_change" | "rejected" | "clarify" | "busy";
  answer: string;   // the model's own words: never stored or shown (owners see fixed templates only)
  intent?: Intent;
  branch?: string | null;
  pr_number?: number | null;
  pr_url?: string | null;
  usage?: { inputTokens?: number; outputTokens?: number };
  stats?: unknown;
};

/** Calls the agent Lambda's IAM-protected function URL, SigV4-signed with the compute role's credentials (no long-lived keys). */
export async function callAgent(request: string, today: string): Promise<AgentResult> {
  const endpoint = new URL(process.env.AGENT_URL!);
  const region = process.env.AGENT_REGION ?? "ap-south-1";
  const body = JSON.stringify({ request, today });
  const req = new HttpRequest({
    method: "POST", protocol: endpoint.protocol, hostname: endpoint.hostname, path: "/change",
    headers: { "content-type": "application/json", host: endpoint.hostname }, body,
  });
  const signer = new SignatureV4({ service: "lambda", region, credentials: fromNodeProviderChain(), sha256: Sha256 });
  const signed = await signer.sign(req);
  const res = await fetch(`${endpoint.origin}/change`, {
    method: "POST", headers: signed.headers as Record<string, string>, body, signal: AbortSignal.timeout(100_000),
  });
  if (!res.ok) throw new Error(`agent HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as AgentResult;
}
