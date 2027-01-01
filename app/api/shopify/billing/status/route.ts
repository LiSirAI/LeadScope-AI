import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchShopifyAppPricingSubscription, mapShopifyPlan, shopifyPlanHandle } from "@/lib/shopify/partner";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const tenantId = request.nextUrl.searchParams.get("workspace") || "";
  const shop = (request.nextUrl.searchParams.get("shop") || "").toLowerCase();
  if (!/^[0-9a-f-]{36}$/i.test(tenantId) || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
    return NextResponse.json({ error: "Invalid workspace or Shopify domain." }, { status: 400 });
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { data: member } = await supabase.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!member) return NextResponse.json({ error: "Workspace access denied." }, { status: 403 });
  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) return NextResponse.json({ error: "Shopify billing storage is not configured." }, { status: 503 });

  const admin = createAdminClient();
  // Verify the store is still actively installed before returning even a
  // recently cached subscription. Uninstall events must not leave a stale
  // paid-plan display available during the cache window.
  const { data: installation, error: installationError } = await admin.from("shopify_installations")
    .select("shopify_shop_gid").eq("tenant_id", tenantId).eq("shop_domain", shop).eq("status", "active").maybeSingle();
  if (installationError) return NextResponse.json({ error: "Shopify installation status could not be verified." }, { status: 503 });
  if (!installation?.shopify_shop_gid) return NextResponse.json({ error: "Shopify store identity is missing. Reconnect the store." }, { status: 503 });

  const { data: cached } = await admin.from("shopify_billing_subscriptions")
    .select("plan_key,plan_handle,status,billing_period,current_period_end,trial_ends_at,cancel_at_end_of_cycle,updated_at")
    .eq("tenant_id", tenantId).eq("shop_domain", shop).maybeSingle();
  const cacheAge = cached?.updated_at ? Date.now() - new Date(cached.updated_at).getTime() : Number.POSITIVE_INFINITY;
  if (cached && cacheAge >= 0 && cacheAge < 5 * 60 * 1000) {
    return NextResponse.json({
      plan: cached.plan_key,
      status: cached.status === "active" ? "active" : "not subscribed",
      planHandle: cached.plan_handle,
      billingPeriod: cached.billing_period,
      currentPeriodEnd: cached.current_period_end,
      trialEndsAt: cached.trial_ends_at,
      cancelAtEndOfCycle: Boolean(cached.cancel_at_end_of_cycle),
      pendingUpdate: null,
      cached: true
    }, { headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  }

  let active;
  try { active = await fetchShopifyAppPricingSubscription(installation.shopify_shop_gid); }
  catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Shopify subscription status could not be checked." }, { status: 503 });
  }

  const planKey = active ? mapShopifyPlan(active.items) : "free";
  const { error } = await admin.from("shopify_billing_subscriptions").upsert({
    tenant_id: tenantId,
    shop_domain: shop,
    subscription_gid: null,
    plan_key: planKey,
    plan_handle: active ? shopifyPlanHandle(active.items) : null,
    status: active ? "active" : "expired",
    billing_period: active?.billingPeriod || null,
    current_period_start: active?.currentBillingCycle?.startTime || null,
    current_period_end: active?.currentBillingCycle?.endTime || null,
    trial_ends_at: active?.trialEndsAt || null,
    cancel_at_end_of_cycle: Boolean(active?.cancelAtEndOfCycle),
    confirmation_url: null,
    test_mode: false,
    updated_at: new Date().toISOString()
  }, { onConflict: "shop_domain" });
  if (error) return NextResponse.json({ error: "Shopify subscription status could not be saved." }, { status: 500 });

  return NextResponse.json({
    plan: planKey,
    status: active ? "active" : "not subscribed",
    planHandle: active ? shopifyPlanHandle(active.items) : null,
    billingPeriod: active?.billingPeriod || null,
    currentPeriodEnd: active?.currentBillingCycle?.endTime || null,
    trialEndsAt: active?.trialEndsAt || null,
    cancelAtEndOfCycle: Boolean(active?.cancelAtEndOfCycle),
    pendingUpdate: active?.pendingUpdate || null
  }, { headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
