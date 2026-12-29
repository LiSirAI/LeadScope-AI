import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptShopifyToken } from "@/lib/shopify/security";

export const runtime = "nodejs";

const planAmounts: Record<string,string | undefined> = {
  starter: process.env.SHOPIFY_PLAN_STARTER_AMOUNT,
  growth: process.env.SHOPIFY_PLAN_GROWTH_AMOUNT,
  scale: process.env.SHOPIFY_PLAN_SCALE_AMOUNT
};

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let body: { workspaceId?: unknown; shopDomain?: unknown; plan?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const tenantId = typeof body.workspaceId === "string" ? body.workspaceId : "";
  const shop = typeof body.shopDomain === "string" ? body.shopDomain.toLowerCase() : "";
  const plan = typeof body.plan === "string" ? body.plan : "";
  if (!/^[0-9a-f-]{36}$/i.test(tenantId) || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop) || !["starter","growth","scale"].includes(plan)) {
    return NextResponse.json({ error: "Choose a valid Shopify store and plan." }, { status: 400 });
  }
  const { data: member } = await supabase.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!member || !["owner","admin"].includes(member.role)) return NextResponse.json({ error: "Only workspace owners and admins can manage Shopify billing." }, { status: 403 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: "Shopify billing storage is not configured." }, { status: 503 });
  const amount = Number(planAmounts[plan]);
  if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: `Shopify billing amount for ${plan} is not configured.` }, { status: 503 });

  const admin = createAdminClient();
  const { data: installation } = await admin.from("shopify_installations")
    .select("encrypted_access_token,api_version").eq("tenant_id", tenantId).eq("shop_domain", shop).eq("status", "active").maybeSingle();
  if (!installation) return NextResponse.json({ error: "No active Shopify connection found." }, { status: 404 });
  const { data: existing } = await admin.from("shopify_billing_subscriptions")
    .select("plan_key,status").eq("shop_domain", shop).maybeSingle();
  if (existing?.status === "pending") {
    return NextResponse.json({ error: "A Shopify subscription approval is already pending for this store. Complete or decline it before starting another plan." }, { status: 409 });
  }
  if (existing?.status === "active" && existing.plan_key === plan) {
    return NextResponse.json({ error: "This Shopify store already has this plan." }, { status: 409 });
  }

  let token: string;
  try { token = decryptShopifyToken(installation.encrypted_access_token); }
  catch { return NextResponse.json({ error: "Shopify token could not be decrypted. Reconnect the store." }, { status: 503 }); }

  const base = (process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin).replace(/\/$/, "");
  const returnUrl = `${base}/api/shopify/billing/return?workspace=${tenantId}&shop=${encodeURIComponent(shop)}`;
  const currencyCode = process.env.SHOPIFY_BILLING_CURRENCY || "USD";
  const test = process.env.SHOPIFY_BILLING_TEST !== "false";
  const response = await fetch(`https://${shop}/admin/api/${installation.api_version}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({
      query: "mutation CreateLeadScopePlan($name: String!, $returnUrl: URL!, $lineItems: [AppSubscriptionLineItemInput!]!, $test: Boolean!, $replacementBehavior: AppSubscriptionReplacementBehavior!) { appSubscriptionCreate(name: $name, returnUrl: $returnUrl, lineItems: $lineItems, test: $test, replacementBehavior: $replacementBehavior) { confirmationUrl appSubscription { id status } userErrors { field message } } }",
      variables: {
        name: `LeadScope AI ${plan.charAt(0).toUpperCase()+plan.slice(1)}`,
        returnUrl,
        test,
        replacementBehavior: "APPLY_IMMEDIATELY",
        lineItems: [{ plan: { appRecurringPricingDetails: { price: { amount: amount.toFixed(2), currencyCode }, interval: "EVERY_30_DAYS" } } }]
      }
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  }).catch(() => null);
  if (!response?.ok) return NextResponse.json({ error: "Shopify could not create the subscription. Check app billing eligibility and configuration." }, { status: 502 });
  const result = await response.json() as { data?: { appSubscriptionCreate?: { confirmationUrl?: string; appSubscription?: { id?: string }; userErrors?: Array<{ message: string }> } }; errors?: unknown[] };
  const mutation = result.data?.appSubscriptionCreate;
  if (result.errors?.length || mutation?.userErrors?.length || !mutation?.confirmationUrl) {
    return NextResponse.json({ error: mutation?.userErrors?.map((e) => e.message).join("; ") || "Shopify returned no billing confirmation URL." }, { status: 502 });
  }
  let confirmation: URL;
  try { confirmation = new URL(mutation.confirmationUrl); } catch { return NextResponse.json({ error: "Shopify returned an invalid billing URL." }, { status: 502 }); }
  if (confirmation.protocol !== "https:" || !confirmation.hostname.endsWith(".myshopify.com")) {
    return NextResponse.json({ error: "Shopify returned an untrusted billing URL." }, { status: 502 });
  }
  const { error } = await admin.from("shopify_billing_subscriptions").upsert({
    tenant_id: tenantId, shop_domain: shop, subscription_gid: mutation.appSubscription?.id || null,
    plan_key: plan, status: "pending", confirmation_url: mutation.confirmationUrl,
    test_mode: test, updated_at: new Date().toISOString()
  }, { onConflict: "shop_domain" });
  if (error) return NextResponse.json({ error: "Subscription was created but could not be recorded." }, { status: 500 });
  return NextResponse.json({ confirmationUrl: mutation.confirmationUrl }, { headers: { "Cache-Control": "no-store" } });
}
