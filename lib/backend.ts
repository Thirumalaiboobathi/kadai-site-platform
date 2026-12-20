import { cookies } from "next/headers";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";

const url = () => process.env.AMPLIFY_BACKEND_URL!;

/** The signed-in owner of this request, or null. */
export async function currentUser() {
  const auth = createServerAuth({
    baseUrl: `${url()}/auth`,
    publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!,
    cookies: await cookies(),
  });
  const { data } = await auth.getUser();
  return data?.user ?? null;
}

/** service_role client (bypasses RLS). Server-side only. Callers MUST scope every query to the signed-in owner. */
export function adminDb() {
  return createClient<any>(url(), { awsCredentialsProvider: fromNodeProviderChain() });
}
