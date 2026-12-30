import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Read a Worker secret from the request's Cloudflare runtime bindings first,
 * then fall back to process.env for local development and Node runtimes.
 * Never log or expose the returned value.
 */
export function getRuntimeSecret(name: string): string | undefined {
  try {
    const context = getCloudflareContext();
    const value = (context.env as Record<string, unknown>)[name];
    if (typeof value === "string" && value.length > 0) return value;
  } catch {
    // No Cloudflare request context (for example, local Node tooling).
  }

  const value = process.env[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
