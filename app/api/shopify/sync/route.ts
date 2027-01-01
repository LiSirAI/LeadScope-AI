import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getShopifyAccessToken } from "@/lib/shopify/access-token";
import { readLimitedBody } from "@/lib/read-limited-body";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";

type Edge = { node: { id: string; name: string; createdAt: string; updatedAt: string; displayFinancialStatus: string; totalPriceSet: { shopMoney: { amount: string; currencyCode: string } } } };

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
  if (!member || !["owner","admin"].includes(member.role)) return NextResponse.json({ error: "Workspace permission denied." }, { status: 403 });

  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) return NextResponse.json({ error: "Shopify server integration is not configured." }, { status: 503 });
  const admin = createAdminClient();
  const { data: installation } = await admin.from("shopify_installations")
    .select("id,tenant_id,shop_domain,api_version,status,order_sync_cursor")
    .eq("tenant_id", tenantId).eq("shop_domain", shop).eq("status", "active").maybeSingle();
  if (!installation) return NextResponse.json({ error: "No active Shopify connection found." }, { status: 404 });

  // Keep the API entitlement check aligned with consume_shopify_order_usage:
  // Shopify Billing takes precedence, with an active/trialing workspace plan
  // (for example, Stripe-managed billing) as the shared-plan fallback.
  const { data: billing, error: billingError } = await admin.from("shopify_billing_subscriptions")
    .select("plan_key,status")
    .eq("tenant_id", tenantId)
    .eq("shop_domain", shop)
    .maybeSingle();
  if (billingError) {
    return NextResponse.json({ error: "Shopify billing status could not be verified." }, { status: 503 });
  }
  let paidPlanActive = billing?.status === "active" &&
    ["starter", "growth", "scale"].includes(billing.plan_key || "");
  // Match the database quota function exactly: an active Shopify subscription
  // is authoritative; workspace billing is consulted only when it is absent or
  // not active. An active Free Shopify record must not be bypassed.
  if (!billing || billing.status !== "active") {
    const { data: workspaceBilling, error: workspaceBillingError } = await admin.from("workspace_subscriptions")
      .select("plan_key,status")
      .eq("tenant_id", tenantId)
      .in("status", ["active", "trialing"])
      .maybeSingle();
    if (workspaceBillingError) {
      return NextResponse.json({ error: "Workspace billing status could not be verified." }, { status: 503 });
    }
    paidPlanActive = ["starter", "growth", "scale"].includes(workspaceBilling?.plan_key || "");
  }
  if (!paidPlanActive) {
    return NextResponse.json({
      error: "Shopify order syncing requires an active paid workspace subscription.",
      code: "SHOPIFY_PAID_PLAN_REQUIRED"
    }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  let token: string;
  try { token = await getShopifyAccessToken(installation.id); }
  catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Shopify access token is unavailable. Reconnect the store if necessary."
    }, { status: 503 });
  }

  let lockUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const lockNow = new Date().toISOString();
  const { data: lockClaim, error: lockError } = await admin.from("shopify_installations")
    .update({ order_sync_lock_until: lockUntil })
    .eq("id", installation.id)
    .or(`order_sync_lock_until.is.null,order_sync_lock_until.lt.${lockNow}`)
    .select("id")
    .maybeSingle();
  if (lockError) return NextResponse.json({ error: "Shopify sync could not acquire its workspace lock." }, { status: 503 });
  if (!lockClaim) return NextResponse.json({ error: "A Shopify order sync is already running. Try again shortly." }, { status: 409 });

  let synced = 0;
  let quotaReached = false;
  try {
    let after: string | null = installation.order_sync_cursor ?? null;
    for (let page = 0; page < 5; page++) {
      // Renew the lease before each page so a slow Shopify response cannot let
      // another worker take over while this worker is still processing orders.
      const renewedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const { data: renewedLock, error: renewError } = await admin.from("shopify_installations")
        .update({ order_sync_lock_until: renewedUntil })
        .eq("id", installation.id)
        .eq("order_sync_lock_until", lockUntil)
        .select("id")
        .maybeSingle();
      if (renewError) return NextResponse.json({ error: "Shopify sync could not renew its workspace lock." }, { status: 503 });
      if (!renewedLock) return NextResponse.json({ error: "Shopify sync lost its workspace lock. Start a new sync." }, { status: 409 });
      lockUntil = renewedUntil;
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
      let result: { data?: { orders?: { edges: Edge[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } }; errors?: unknown[] };
      try {
        result = await response.json() as typeof result;
      } catch {
        return NextResponse.json({ error: "Shopify returned an unreadable order response." }, { status: 502 });
      }
      if (result.errors?.length || !result.data?.orders) return NextResponse.json({ error: "Shopify returned an invalid order response." }, { status: 502 });

      for (const edge of result.data.orders.edges) {
        const order = edge.node;
        const { error } = await admin.rpc("upsert_shopify_order_with_quota", {
          p_tenant_id: tenantId,
          p_shop_domain: shop,
          p_shopify_order_gid: order.id,
          p_order_name: order.name,
          p_currency: order.totalPriceSet.shopMoney.currencyCode,
          p_total_amount: Number(order.totalPriceSet.shopMoney.amount),
          p_financial_status: order.displayFinancialStatus,
          p_created_at_shopify: order.createdAt,
          p_updated_at_shopify: order.updatedAt
        });
        if (error?.code === "54000") { quotaReached = true; break; }
        if (error) return NextResponse.json({ error: "A Shopify order could not be saved safely." }, { status: 500 });
        synced++;
      }
      // Persist the cursor only after every order in this page was saved. If a
      // quota or database error interrupts a page, the next run safely replays it;
      // the order upsert is idempotent and avoids skipping partially saved orders.
      if (quotaReached) break;
      const nextCursor = result.data.orders.pageInfo.hasNextPage
        ? result.data.orders.pageInfo.endCursor
        : null;
      const { data: cursorSaved, error: cursorError } = await admin.from("shopify_installations")
        .update({ order_sync_cursor: nextCursor })
        .eq("id", installation.id)
        .eq("order_sync_lock_until", lockUntil)
        .select("id")
        .maybeSingle();
      if (cursorError || !cursorSaved) {
        return NextResponse.json({ error: "Orders were saved, but the sync cursor could not be checkpointed. Retry the sync safely." }, { status: 500 });
      }
      if (!nextCursor) break;
      after = nextCursor;
    }

    const { data: syncSaved, error: syncError } = await admin.from("shopify_installations")
      .update({ last_order_sync_at: new Date().toISOString() })
      .eq("id", installation.id)
      .eq("order_sync_lock_until", lockUntil)
      .select("id")
      .maybeSingle();
    if (syncError || !syncSaved) return NextResponse.json({ error: "Orders were synced, but the sync timestamp could not be saved because the sync lock was lost." }, { status: 500 });
  } finally {
    await admin.from("shopify_installations")
      .update({ order_sync_lock_until: null })
      .eq("id", installation.id)
      .eq("order_sync_lock_until", lockUntil);
  }
  return NextResponse.json({ synced, quotaReached }, { headers: { "Cache-Control": "no-store" } });
}
