import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getShopifyAccessToken } from "@/lib/shopify/access-token";
import { ensureShopifyWebhookSubscriptions } from "@/lib/shopify/webhooks";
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
 * Scheduled maintenance refreshes expiring offline tokens and repairs missing
 * shop-specific webhook subscriptions for active stores. Both operations are
 * idempotent and process bounded batches.
 */
export async function POST(request: NextRequest) {
  const secret = getRuntimeSecret("LEADSCOPE_CRON_SECRET");
  if (!secret || secret.length < 32 || !validBearer(request, secret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  if (new URL(request.url).searchParams.get("auth_check") === "1") {
    return NextResponse.json({ authorized: true }, { headers: { "Cache-Control": "no-store" } });
  }
  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) {
    return NextResponse.json({ error: "Maintenance service is not configured." }, { status: 503 });
  }

  const admin = createAdminClient();
  const cutoffs = getShopifyTokenMaintenanceCutoffs();
  const { data: expiring, error: tokenQueryError } = await admin.from("shopify_installations")
    .select("id")
    .eq("status", "active")
    .not("encrypted_refresh_token", "is", null)
    .gt("refresh_token_expires_at", cutoffs.now)
    .or(`access_token_expires_at.lte.${cutoffs.accessTokenBefore},refresh_token_expires_at.lte.${cutoffs.refreshTokenBefore}`)
    .order("access_token_expires_at", { ascending: true, nullsFirst: false })
    .limit(25);
  if (tokenQueryError) return NextResponse.json({ error: "Shopify token maintenance could not load expiring installations." }, { status: 500 });

  const refreshResults = await Promise.all((expiring ?? []).map(async (installation) => {
    try {
      await getShopifyAccessToken(installation.id, { forceRefresh: true });
      return true;
    } catch {
      return false;
    }
  }));

  const { data: activeStores, error: storeQueryError } = await admin.from("shopify_installations")
    .select("id,shop_domain,api_version")
    .eq("status", "active")
    .not("encrypted_refresh_token", "is", null)
    .gt("refresh_token_expires_at", cutoffs.now)
    .order("created_at", { ascending: true })
    .limit(25);
  if (storeQueryError) return NextResponse.json({ error: "Shopify webhook maintenance could not load active stores." }, { status: 500 });

  // NEXT_PUBLIC_SITE_URL can be build-time-only in Workers. Derive the canonical
  // public origin from this authenticated request when no runtime binding exists.
  const appUrl = getRuntimeSecret("NEXT_PUBLIC_SITE_URL") || new URL(request.url).origin;

  const webhookResults = await Promise.all((activeStores ?? []).map(async (store) => {
    try {
      const accessToken = await getShopifyAccessToken(store.id);
      const result = await ensureShopifyWebhookSubscriptions({
        shopDomain: store.shop_domain,
        accessToken,
        apiVersion: store.api_version || getRuntimeSecret("SHOPIFY_API_VERSION") || "2026-10",
        appUrl
      });
      return {
        ok: result.failedTopics.length === 0,
        registered: result.registered,
        alreadyPresent: result.alreadyPresent,
        errors: result.failedTopics.map((item) => ({ topic: item.topic, error: item.error }))
      };
    } catch (error) {
      return { ok: false, registered: 0, alreadyPresent: 0, errors: [{ topic: "ALL", error: error instanceof Error ? error.message.slice(0, 400) : "Unknown Shopify webhook registration error." }] };
    }
  }));

  const refreshed = refreshResults.filter(Boolean).length;
  const refreshFailed = refreshResults.length - refreshed;
  const webhooksRegistered = webhookResults.reduce((sum, item) => sum + item.registered, 0);
  const webhookFailed = webhookResults.filter((item) => !item.ok).length;

  return NextResponse.json(
    {
      checked: expiring?.length ?? 0,
      refreshed,
      failed: refreshFailed,
      webhookStoresChecked: activeStores?.length ?? 0,
      webhooksRegistered,
      webhooksAlreadyPresent: webhookResults.reduce((sum, item) => sum + item.alreadyPresent, 0),
      webhookFailed,
      webhookStatus: webhookFailed ? "partial" : "ok",
      webhookErrors: webhookResults.flatMap((item, index) => item.ok ? [] : item.errors.map((failure) => ({ shopDomain: activeStores?.[index]?.shop_domain, ...failure })))
    },
    { status: refreshFailed ? 500 : 200, headers: { "Cache-Control": "no-store" } }
  );
}
