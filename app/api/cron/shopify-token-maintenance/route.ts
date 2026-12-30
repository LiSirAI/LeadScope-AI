import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getShopifyAccessToken } from "@/lib/shopify/access-token";
import { getRuntimeSecret } from "@/lib/cloudflare-env";
import { getShopifyTokenMaintenanceCutoffs } from "@/lib/shopify/token-maintenance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validBearer(request: NextRequest, secret: string) {
  const header = request.headers.get("authorization") || "";
  const supplied = header.match(/^Bearer\s+(.+)$/i)?.[1] || "";
  const left = Buffer.from(supplied);
  const right = Buffer.from(secret);
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
}

/**
 * Scheduled maintenance endpoint. Refreshes expiring access-token and refresh-token pairs before
 * Shopify's 90-day refresh-token lifetime ends, even for stores that have had
 * no recent orders or manual syncs.
 */
export async function POST(request: NextRequest) {
  const secret = getRuntimeSecret("LEADSCOPE_CRON_SECRET");
  if (!secret || secret.length < 32 || !validBearer(request, secret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  // Auth-only smoke test: proves the production Worker accepts the configured
  // bearer secret without touching Shopify installations or Supabase.
  if (new URL(request.url).searchParams.get("auth_check") === "1") {
    return NextResponse.json({ authorized: true }, { headers: { "Cache-Control": "no-store" } });
  }
  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) {
    return NextResponse.json({ error: "Maintenance service is not configured." }, { status: 503 });
  }

  const admin = createAdminClient();
  const cutoffs = getShopifyTokenMaintenanceCutoffs();
  const { data: installations, error } = await admin.from("shopify_installations")
    .select("id")
    .eq("status", "active")
    .not("encrypted_refresh_token", "is", null)
    .gt("refresh_token_expires_at", cutoffs.now)
    .or(`access_token_expires_at.lte.${cutoffs.accessTokenBefore},refresh_token_expires_at.lte.${cutoffs.refreshTokenBefore}`)
    .order("access_token_expires_at", { ascending: true, nullsFirst: false })
    .limit(25);

  if (error) return NextResponse.json({ error: "Shopify token maintenance could not load installations." }, { status: 500 });

  // Refresh a bounded batch concurrently. The scheduled workflow runs
  // hourly, so a large merchant base is drained steadily without a long request.
  const results = await Promise.all((installations ?? []).map(async (installation) => {
    try {
      await getShopifyAccessToken(installation.id, { forceRefresh: true });
      return true;
    } catch {
      return false;
    }
  }));
  const refreshed = results.filter(Boolean).length;
  const failed = results.length - refreshed;

  return NextResponse.json(
    { checked: installations?.length ?? 0, refreshed, failed },
    { status: failed ? 500 : 200, headers: { "Cache-Control": "no-store" } }
  );
}
