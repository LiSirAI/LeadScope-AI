import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptShopifyToken } from "@/lib/shopify/security";

export const runtime = "nodejs";

type Edge = { cursor: string; node: { id: string; name: string; createdAt: string; updatedAt: string; displayFinancialStatus: string; totalPriceSet: { shopMoney: { amount: string; currencyCode: string } } } };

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
  if (!member || !["owner","admin"].includes(member.role)) return NextResponse.json({ error: "Workspace permission denied." }, { status: 403 });

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: "Shopify server integration is not configured." }, { status: 503 });
  const admin = createAdminClient();
  const { data: installation } = await admin.from("shopify_installations")
    .select("tenant_id,shop_domain,encrypted_access_token,api_version,status")
    .eq("tenant_id", tenantId).eq("shop_domain", shop).eq("status", "active").maybeSingle();
  if (!installation) return NextResponse.json({ error: "No active Shopify connection found." }, { status: 404 });

  let token: string;
  try { token = decryptShopifyToken(installation.encrypted_access_token); }
  catch { return NextResponse.json({ error: "Shopify token could not be decrypted. Reconnect the store." }, { status: 503 }); }

  let after: string | null = null;
  let synced = 0;
  let quotaReached = false;
  for (let page = 0; page < 5; page++) {
    const response = await fetch(`https://${shop}/admin/api/${installation.api_version}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
      body: JSON.stringify({
        query: "query LeadScopeOrders($after: String) { orders(first: 100, after: $after, sortKey: CREATED_AT, reverse: true) { edges { cursor node { id name createdAt updatedAt displayFinancialStatus totalPriceSet { shopMoney { amount currencyCode } } } } pageInfo { hasNextPage endCursor } } }",
        variables: { after }
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000)
    }).catch(() => null);
    if (!response?.ok) return NextResponse.json({ error: "Shopify order sync request failed." }, { status: 502 });
    const result = await response.json() as { data?: { orders?: { edges: Edge[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } }; errors?: unknown[] };
    if (result.errors?.length || !result.data?.orders) return NextResponse.json({ error: "Shopify returned an invalid order response." }, { status: 502 });

    for (const edge of result.data.orders.edges) {
      const order = edge.node;
      const { data: existingOrder, error: existingError } = await admin.from("shopify_orders")
        .select("id").eq("shop_domain", shop).eq("shopify_order_gid", order.id).maybeSingle();
      if (existingError) return NextResponse.json({ error: "Existing Shopify order could not be checked." }, { status: 500 });
      if (!existingOrder) {
        const { data: allowed, error: quotaError } = await admin.rpc("consume_workspace_usage", {
          p_tenant_id: tenantId, p_metric_key: "shopify_orders_synced", p_quantity: 1
        });
        if (quotaError) return NextResponse.json({ error: "Workspace usage quota could not be checked." }, { status: 503 });
        if (!allowed) { quotaReached = true; break; }
      }
      const { error } = await admin.from("shopify_orders").upsert({
        tenant_id: tenantId, shop_domain: shop, shopify_order_gid: order.id,
        order_name: order.name, currency: order.totalPriceSet.shopMoney.currencyCode,
        total_amount: Number(order.totalPriceSet.shopMoney.amount),
        financial_status: order.displayFinancialStatus,
        created_at_shopify: order.createdAt, updated_at_shopify: order.updatedAt,
        synced_at: new Date().toISOString()
      }, { onConflict: "shop_domain,shopify_order_gid" });
      if (error) return NextResponse.json({ error: "A Shopify order could not be saved." }, { status: 500 });
      synced++;
    }
    if (quotaReached || !result.data.orders.pageInfo.hasNextPage || !result.data.orders.pageInfo.endCursor) break;
    after = result.data.orders.pageInfo.endCursor;
  }

  await admin.from("shopify_installations").update({ last_order_sync_at: new Date().toISOString() })
    .eq("tenant_id", tenantId).eq("shop_domain", shop);
  return NextResponse.json({ synced, quotaReached }, { headers: { "Cache-Control": "no-store" } });
}
