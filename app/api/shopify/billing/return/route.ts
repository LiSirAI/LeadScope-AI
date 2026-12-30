import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchShopifyAppPricingSubscription, mapShopifyPlan, shopifyPlanHandle } from "@/lib/shopify/partner";
import { validShopDomain } from "@/lib/shopify/security";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const shop = (request.nextUrl.searchParams.get("shop") || "").toLowerCase();
  if (!validShopDomain(shop)) return NextResponse.redirect(new URL("/sources?error=Invalid%20Shopify%20welcome%20link", request.url));

  // Require a signed-in workspace administrator before using privileged
  // Partner API credentials or writing subscription state.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `/api/shopify/billing/return?shop=${shop}`);
    return NextResponse.redirect(login);
  }

  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) return NextResponse.redirect(new URL("/sources?error=Shopify%20billing%20storage%20unavailable", request.url));
  const admin = createAdminClient();
  const { data: installation } = await admin.from("shopify_installations")
    .select("tenant_id,shopify_shop_gid").eq("shop_domain", shop).eq("status", "active").maybeSingle();
  if (!installation?.shopify_shop_gid) return NextResponse.redirect(new URL("/sources?error=Shopify%20store%20not%20connected", request.url));

  const { data: membership } = await supabase.from("tenant_members").select("role")
    .eq("tenant_id", installation.tenant_id).eq("user_id", user.id).maybeSingle();
  if (!membership || !["owner", "admin"].includes(membership.role)) {
    return NextResponse.redirect(new URL("/sources?error=Shopify%20billing%20permission%20denied", request.url));
  }

  let active;
  try { active = await fetchShopifyAppPricingSubscription(installation.shopify_shop_gid); }
  catch { return NextResponse.redirect(new URL("/sources?error=Shopify%20subscription%20could%20not%20be%20verified", request.url)); }
  if (!active) return NextResponse.redirect(new URL("/sources?shopify_billing=not_active", request.url));

  const { error } = await admin.from("shopify_billing_subscriptions").upsert({
    tenant_id: installation.tenant_id,
    shop_domain: shop,
    subscription_gid: null,
    plan_key: mapShopifyPlan(active.items),
    plan_handle: shopifyPlanHandle(active.items),
    status: "active",
    billing_period: active.billingPeriod,
    current_period_start: active.currentBillingCycle?.startTime || null,
    current_period_end: active.currentBillingCycle?.endTime || null,
    trial_ends_at: active.trialEndsAt || null,
    cancel_at_end_of_cycle: Boolean(active.cancelAtEndOfCycle),
    confirmation_url: null,
    test_mode: false,
    updated_at: new Date().toISOString()
  }, { onConflict: "shop_domain" });
  if (error) return NextResponse.redirect(new URL("/sources?error=Could%20not%20save%20Shopify%20subscription", request.url));

  return NextResponse.redirect(new URL("/sources?shopify_billing=active", request.url));
}
