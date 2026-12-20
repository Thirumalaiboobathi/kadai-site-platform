"use client";
import { createClient } from "@aws-amplifygen3/backend-client-js";

let client: ReturnType<typeof createClient<any>> | undefined;
/** Browser client. Call only from effects and event handlers, never while rendering. */
export function backend() {
  if (!client) {
    client = createClient<any>(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, {
      auth: { sessionStore: "cookie" },   // lets server routes see the session
    });
  }
  return client;
}
