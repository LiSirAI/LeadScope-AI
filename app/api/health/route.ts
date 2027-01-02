import { NextResponse } from "next/server";
import { getRuntimeSecret } from "@/lib/cloudflare-env";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Lightweight deployment diagnostic.
 * Reports configuration presence only; never returns URLs, keys, or secrets.
 * Deliberately excluded from the Supabase auth middleware.
 */
export async function GET() {
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  );
  // Expose only a boolean readiness signal, never the secret or its value.
  const maintenanceSecret = getRuntimeSecret("LEADSCOPE_CRON_SECRET");
  const maintenanceSecretConfigured = Boolean(maintenanceSecret && maintenanceSecret.length >= 32);
  const supabaseAdminServiceRoleConfigured = Boolean(getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY"));
  const rateLimitSecretConfigured = Boolean((getRuntimeSecret("LEADSCOPE_RATE_LIMIT_SECRET") || "").length >= 32);
  const openAIKeyConfigured = Boolean(getRuntimeSecret("OPENAI_API_KEY"));
  const turnstileSecretConfigured = Boolean(getRuntimeSecret("TURNSTILE_SECRET_KEY"));
  const shopifyApiKeyConfigured = Boolean(getRuntimeSecret("SHOPIFY_API_KEY"));
  const shopifyApiSecretConfigured = Boolean(getRuntimeSecret("SHOPIFY_API_SECRET"));
  const shopifyTokenEncryptionKey = getRuntimeSecret("SHOPIFY_TOKEN_ENCRYPTION_KEY") || "";
  const shopifyTokenEncryptionKeyConfigured = Buffer.from(shopifyTokenEncryptionKey, "base64").length === 32;
  const shopifyPartnerIdConfigured = /^\d+$/.test(getRuntimeSecret("SHOPIFY_PARTNER_ID") || "");
  const shopifyPartnerApiTokenConfigured = Boolean(getRuntimeSecret("SHOPIFY_PARTNER_API_TOKEN"));
  const shopifyAppGidConfigured = /^gid:\/\/shopify\/App\//.test(getRuntimeSecret("SHOPIFY_APP_GID") || "");
  const shopifyAppHandleConfigured = /^[a-z0-9-]{2,100}$/.test(getRuntimeSecret("SHOPIFY_APP_HANDLE") || "");
  const shopifyPartnerApiVersionConfigured = /^\\d{4}-\\d{2}$/.test(getRuntimeSecret("SHOPIFY_PARTNER_API_VERSION") || "");
  const shopifyStarterPlanHandleConfigured = /^[a-z0-9][a-z0-9_-]{1,99}$/.test(getRuntimeSecret("SHOPIFY_PLAN_HANDLE_STARTER") || "");
  const shopifyGrowthPlanHandleConfigured = /^[a-z0-9][a-z0-9_-]{1,99}$/.test(getRuntimeSecret("SHOPIFY_PLAN_HANDLE_GROWTH") || "");
  const shopifyScalePlanHandleConfigured = /^[a-z0-9][a-z0-9_-]{1,99}$/.test(getRuntimeSecret("SHOPIFY_PLAN_HANDLE_SCALE") || "");
  let cloudflareContextAvailable = false;
  let workerSecretBindingPresent = false;
  try {
    const context = getCloudflareContext();
    cloudflareContextAvailable = true;
    const bindings = context.env as Record<string, unknown>;
    const binding = bindings.LEADSCOPE_CRON_SECRET;
    workerSecretBindingPresent = typeof binding === "string" && binding.length >= 32;
  } catch {
    // Keep diagnostics safe when no Cloudflare request context is available.
  }
  const processEnvSecretPresent = Boolean(
    typeof process.env.LEADSCOPE_CRON_SECRET === "string" &&
      process.env.LEADSCOPE_CRON_SECRET.length >= 32
  );

  return NextResponse.json(
    {
      status: supabaseConfigured ? "ok" : "degraded",
      checks: {
        supabasePublicConfig: supabaseConfigured,
        maintenanceSecretConfigured,
        supabaseAdminServiceRoleConfigured,
        rateLimitSecretConfigured,
        openAIKeyConfigured,
        turnstileSecretConfigured,
        shopifyApiKeyConfigured,
        shopifyApiSecretConfigured,
        shopifyTokenEncryptionKeyConfigured,
        shopifyPartnerIdConfigured,
        shopifyPartnerApiTokenConfigured,
        shopifyAppGidConfigured,
        shopifyAppHandleConfigured,
        shopifyPartnerApiVersionConfigured,
        shopifyStarterPlanHandleConfigured,
        shopifyGrowthPlanHandleConfigured,
        shopifyScalePlanHandleConfigured,
        cloudflareContextAvailable,
        workerSecretBindingPresent,
        processEnvSecretPresent,
      },
      timestamp: new Date().toISOString(),
    },
    {
      status: supabaseConfigured ? 200 : 503,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
