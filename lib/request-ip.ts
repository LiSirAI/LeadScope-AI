import { isIP } from "node:net";
import { NextRequest } from "next/server";

/**
 * Read the client IP header supplied by the hosting edge.
 * Cloudflare overwrites CF-Connecting-IP on requests reaching Workers.
 * Netlify's header remains as a rollback-compatible fallback.
 * Never trust arbitrary x-forwarded-for values.
 */
export function getTrustedClientIp(request: NextRequest): string | null {
  const cloudflareIp = request.headers.get("cf-connecting-ip")?.trim() || "";
  if (cloudflareIp && isIP(cloudflareIp)) return cloudflareIp;

  const netlifyIp = request.headers.get("x-nf-client-connection-ip")?.trim() || "";
  if (netlifyIp && isIP(netlifyIp)) return netlifyIp;

  return null;
}
