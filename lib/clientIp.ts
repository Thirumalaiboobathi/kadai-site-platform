// The caller's network address as a keyed hash, so the demo's per-IP limit never stores the address itself.

/** CloudFront puts the viewer's address in `cloudfront-viewer-address` (ip:port). Else the LAST x-forwarded-for entry is the one our own proxy added; earlier ones are client-supplied. */
export function clientIp(headers: Headers): string {
  const cf = headers.get("cloudfront-viewer-address");
  if (cf) return cf.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  const xff = (headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return xff[xff.length - 1] ?? headers.get("x-real-ip") ?? "unknown";
}

/** HMAC-SHA-256(secret, ip) as hex (first 32 chars). */
export async function ipHash(ip: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`kadai-ip:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(ip)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
