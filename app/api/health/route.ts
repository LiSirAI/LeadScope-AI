import { NextResponse } from "next/server";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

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

  return NextResponse.json(
    {
      status: supabaseConfigured ? "ok" : "degraded",
      checks: {
        supabasePublicConfig: supabaseConfigured,
        maintenanceSecretConfigured,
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
