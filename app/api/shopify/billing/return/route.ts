import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptShopifyToken } from "@/lib/shopify/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const tenantId = request.nextUrl.searchParams.get("workspace") || "";
  const shop = (request.nextUrl.searchParams.get("shop") || "").toLowerCase();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  const { data: member } = await supabase.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!member || !["owner","admin"].includes(member.role)) return NextResponse.redirect(new URL("/sources?error=Shopify%20billing%20permission%20denied", request.url));
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.redirect(new URL("/sources?error=Shopify%20billing%20storage%20unavailable", request.url));
  const admin = createAdminClient();
  const { data: installation } = await admin.from("shopify_installations").select("encrypted_access_token,api_version")
    .eq("tenant_id", tenantId).eq("shop_domain", shop).eq("status", "active").maybeSingle();
  if (!installation) return NextResponse.redirect(new URL("/sources?error=Shopify%20store%20not%20connected", request.url));
  let token: string;
  try { token = decryptShopifyToken(installation.encrypted_access_token); }
  catch { return NextResponse.redirect(new URL("/sources?error=Shopify%20token%20invalid", request.url)); }

  const response = await fetch(`https://${shop}/admin/api/${installation.api_version}/graphql.json`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query: "query { currentAppInstallation { activeSubscriptions { id name status test currentPeriodEnd } } }" }),
    cache: "no-store", signal: AbortSignal.timeout(15000)
  }).catch(() => null);
  if (!response?.ok) return NextResponse.redirect(new URL("/sources?error=Could%20not%20verify%20Shopify%20subscription", request.url));
  const result = await response.json() as { data?: { currentAppInstallation?: { activeSubscriptions?: Array<{ id: string; name: string; status: string; test: boolean; currentPeriodEnd?: string | null }> } }; errors?: unknown[] };
  if (result.errors?.length) return NextResponse.redirect(new URL("/sources?error=Shopify%20subscription%20verification%20failed", request.url));
  const active = result.data?.currentAppInstallation?.activeSubscriptions?.[0];
  const { data: pending } = await admin.from("shopify_billing_subscriptions").select("plan_key")
    .eq("tenant_id", tenantId).eq("shop_domain", shop).maybeSingle();
  if (!active) {
    await admin.from("shopify_billing_subscriptions").update({ status: "declined", confirmation_url: null, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId).eq("shop_domain", shop).eq("status", "pending");
    return NextResponse.redirect(new URL("/sources?shopify_billing=not_active", request.url));
  }
  const { error } = await admin.from("shopify_billing_subscriptions").upsert({
    tenant_id: tenantId, shop_domain: shop, subscription_gid: active.id,
    plan_key: pending?.plan_key || (active.name.toLowerCase().includes("scale") ? "scale" : active.name.toLowerCase().includes("growth") ? "growth" : "starter"),
    status: active.status.toLowerCase() === "active" ? "active" : "pending",
    test_mode: active.test, current_period_end: active.currentPeriodEnd || null,
    confirmation_url: null, updated_at: new Date().toISOString()
  }, { onConflict: "shop_domain" });
  if (error) return NextResponse.redirect(new URL("/sources?error=Could%20not%20save%20Shopify%20subscription", request.url));
  return NextResponse.redirect(new URL("/sources?shopify_billing=active", request.url));
}
