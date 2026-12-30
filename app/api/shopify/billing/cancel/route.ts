import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readLimitedBody } from "@/lib/read-limited-body";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const bodyRead = await readLimitedBody(request, 4_000);
  if (!bodyRead.ok) {
    return NextResponse.json(
      { error: bodyRead.reason === "too_large" ? "Request body is too large." : "Request body could not be read." },
      { status: bodyRead.reason === "too_large" ? 413 : 400 }
    );
  }
  let body: { workspaceId?: unknown; shopDomain?: unknown };
  try {
    body = JSON.parse(bodyRead.body) as { workspaceId?: unknown; shopDomain?: unknown };
    if (!body || Array.isArray(body) || typeof body !== "object") throw new Error("Invalid body");
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const tenantId = typeof body.workspaceId === "string" ? body.workspaceId : "";
  const shop = typeof body.shopDomain === "string" ? body.shopDomain.toLowerCase() : "";
  if (!/^[0-9a-f-]{36}$/i.test(tenantId) || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
    return NextResponse.json({ error: "Invalid workspace or Shopify domain." }, { status: 400 });
  }
  const { data: member } = await supabase.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!member || !["owner","admin"].includes(member.role)) return NextResponse.json({ error: "Shopify billing permission denied." }, { status: 403 });
  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) return NextResponse.json({ error: "Shopify billing storage is not configured." }, { status: 503 });

  const partnerId = getRuntimeSecret("SHOPIFY_PARTNER_ID") || "";
  const partnerToken = getRuntimeSecret("SHOPIFY_PARTNER_API_TOKEN") || "";
  const appId = getRuntimeSecret("SHOPIFY_APP_GID") || "";
  const version = getRuntimeSecret("SHOPIFY_PARTNER_API_VERSION") || "2026-10";
  if (!/^\d+$/.test(partnerId) || !partnerToken || !/^gid:\/\/shopify\/App\//.test(appId)) {
    return NextResponse.json({ error: "Shopify Partner API cancellation credentials are not configured." }, { status: 503 });
  }

  const admin = createAdminClient();
  const { data: installation } = await admin.from("shopify_installations").select("shopify_shop_gid")
    .eq("tenant_id", tenantId).eq("shop_domain", shop).eq("status", "active").maybeSingle();
  if (!installation?.shopify_shop_gid) return NextResponse.json({ error: "Shopify store identity is missing." }, { status: 404 });

  const response = await fetch(`https://partners.shopify.com/${partnerId}/api/${version}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": partnerToken },
    body: JSON.stringify({
      query: "mutation LeadScopeCancel($appId: ID!, $shopId: ID!, $prorate: Boolean!, $skipFinalUsageCharge: Boolean!, $deferCancellation: Boolean!) { appSubscriptionCancel(appId: $appId, shopId: $shopId, prorate: $prorate, skipFinalUsageCharge: $skipFinalUsageCharge, deferCancellation: $deferCancellation) { appSubscription { cancelledAt cancelAtEndOfCycle } userErrors { message } } }",
      variables: { appId, shopId: installation.shopify_shop_gid, prorate: false, skipFinalUsageCharge: false, deferCancellation: true }
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  }).catch(() => null);
  if (!response?.ok) return NextResponse.json({ error: "Shopify Partner API cancellation request failed." }, { status: 502 });
  let result: { data?: { appSubscriptionCancel?: { appSubscription?: { cancelledAt?: string | null; cancelAtEndOfCycle?: boolean }; userErrors?: Array<{ message: string }> } }; errors?: unknown[] };
  try {
    result = await response.json() as typeof result;
  } catch {
    return NextResponse.json({ error: "Shopify returned an unreadable cancellation response." }, { status: 502 });
  }
  const mutation = result.data?.appSubscriptionCancel;
  if (result.errors?.length || mutation?.userErrors?.length || !mutation?.appSubscription) {
    return NextResponse.json({ error: mutation?.userErrors?.map((e) => e.message).join("; ") || "Shopify returned no cancellation result." }, { status: 502 });
  }
  const scheduled = Boolean(mutation.appSubscription.cancelAtEndOfCycle);
  const { error } = await admin.from("shopify_billing_subscriptions").update({
    status: scheduled ? "active" : "cancelled",
    cancel_at_end_of_cycle: scheduled,
    updated_at: new Date().toISOString()
  }).eq("tenant_id", tenantId).eq("shop_domain", shop);
  if (error) return NextResponse.json({ error: "Shopify updated the subscription, but LeadScope could not save its status." }, { status: 500 });
  return NextResponse.json({ status: scheduled ? "cancels at end of billing cycle" : "cancelled" }, { headers: { "Cache-Control": "no-store" } });
}
