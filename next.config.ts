import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Safe for browsers: the publishable key only grants anon / the signed-in user's role (RLS protects rows).
  env: {
    AMPLIFY_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
  },
};
export default nextConfig;
