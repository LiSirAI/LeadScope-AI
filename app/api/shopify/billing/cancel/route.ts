import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptShopifyToken } from "@/lib/shopify/security";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let body: { workspaceId?: unknown; shopDomain?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const tenantId = typeof body.workspaceId === "string" ? body.workspaceId : "";
  const shop = typeof body.shopDomain === "string" ? body.shopDomain.toLowerCase() : "";
  if (!/^[0-9a-f-]{36}$/i.test(tenantId) || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
    return NextResponse.json({ error: "Invalid workspace or Shopify domain." }, { status: 400 });
  }
  const { data: member } = await supabase.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!member || !["owner","admin"].includes(member.role)) return NextResponse.json({ error: "Shopify billing permission denied." }, { status: 403 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: "Shopify billing storage is not configured." }, { status: 503 });
  const admin = createAdminClient();
  const { data: installation } = await admin.from("shopify_installations").select("encrypted_access_token,api_version")
    .eq("tenant_id", tenantId).eq("shop_domain", shop).eq("status", "active").maybeSingle();
  const { data: subscription } = await admin.from("shopify_billing_subscriptions").select("subscription_gid,status")
    .eq("tenant_id", tenantId).eq("shop_domain", shop).maybeSingle();
  if (!installation || !subscription?.subscription_gid || subscription.status !== "active") {
    return NextResponse.json({ error: "No active Shopify subscription found." }, { status: 404 });
  }
  let token: string;
  try { token = decryptShopifyToken(installation.encrypted_access_token); }
  catch { return NextResponse.json({ error: "Shopify token could not be decrypted. Reconnect the store." }, { status: 503 }); }
  const response = await fetch(`https://${shop}/admin/api/${installation.api_version}/graphql.json`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({
      query: "mutation CancelLeadScopeSubscription($id: ID!, $prorate: Boolean!) { appSubscriptionCancel(id: $id, prorate: $prorate) { appSubscription { id status } userErrors { message } } }",
      variables: { id: subscription.subscription_gid, prorate: false }
    }),
    cache: "no-store", signal: AbortSignal.timeout(15000)
  }).catch(() => null);
  if (!response?.ok) return NextResponse.json({ error: "Shopify subscription cancellation failed." }, { status: 502 });
  const result = await response.json() as { data?: { appSubscriptionCancel?: { appSubscription?: { id: string; status: string }; userErrors?: Array<{ message: string }> } }; errors?: unknown[] };
  const mutation = result.data?.appSubscriptionCancel;
  if (result.errors?.length || mutation?.userErrors?.length || !mutation?.appSubscription) {
    return NextResponse.json({ error: mutation?.userErrors?.map((e) => e.message).join("; ") || "Shopify returned no cancellation result." }, { status: 502 });
  }
  const { error } = await admin.from("shopify_billing_subscriptions").update({
    status: mutation.appSubscription.status.toLowerCase() === "cancelled" ? "cancelled" : "pending",
    updated_at: new Date().toISOString()
  }).eq("shop_domain", shop).eq("tenant_id", tenantId);
  if (error) return NextResponse.json({ error: "Shopify cancelled the plan, but local status could not be updated." }, { status: 500 });
  return NextResponse.json({ status: mutation.appSubscription.status });
}
