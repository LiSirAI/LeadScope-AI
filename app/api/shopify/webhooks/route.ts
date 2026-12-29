import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptShopifyToken, validShopDomain, verifyShopifyWebhook } from "@/lib/shopify/security";
import { fetchShopifyAppPricingSubscription, mapShopifyPlan, shopifyPlanHandle } from "@/lib/shopify/partner";

export const runtime = "nodejs";

type OrderPayload = {
  id?: number | string;
  admin_graphql_api_id?: string;
};

async function loadOrder(shop: string, token: string, orderId: string, version: string) {
  const response = await fetch(`https://${shop}/admin/api/${version}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({
      query: "query LeadScopeOrder($id: ID!) { order(id: $id) { id name createdAt updatedAt displayFinancialStatus totalPriceSet { shopMoney { amount currencyCode } } } }",
      variables: { id: orderId }
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("Shopify order query failed");
  const json = await response.json() as {
    data?: { order?: { id: string; name: string; createdAt: string; updatedAt: string; displayFinancialStatus: string; totalPriceSet: { shopMoney: { amount: string; currencyCode: string } } } | null };
    errors?: unknown[];
  };
  if (json.errors?.length) throw new Error("Shopify GraphQL returned errors");
  return json.data?.order ?? null;
}

export async function POST(request: NextRequest) {
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook verification is not configured." }, { status: 500 });

  const maxWebhookBytes = 2_000_000;
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxWebhookBytes) {
    return NextResponse.json({ error: "Webhook payload is too large." }, { status: 413 });
  }

  const reader = request.body?.getReader();
  if (!reader) return NextResponse.json({ error: "Webhook payload is missing." }, { status: 400 });
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxWebhookBytes) {
        await reader.cancel();
        return NextResponse.json({ error: "Webhook payload is too large." }, { status: 413 });
      }
      chunks.push(value);
    }
  } catch {
    return NextResponse.json({ error: "Webhook payload could not be read." }, { status: 400 });
  } finally {
    reader.releaseLock();
  }
  const rawBody = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
  const hmac = request.headers.get("x-shopify-hmac-sha256");
  if (!verifyShopifyWebhook(rawBody, hmac, secret)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  const shop = (request.headers.get("x-shopify-shop-domain") || "").toLowerCase();
  const topic = (request.headers.get("x-shopify-topic") || "").toLowerCase();
  const deliveryId = request.headers.get("x-shopify-webhook-id") || "";
  if (!validShopDomain(shop) || !topic || !deliveryId) return NextResponse.json({ error: "Invalid webhook headers." }, { status: 400 });

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
    if (!payload || Array.isArray(payload) || typeof payload !== "object") throw new Error("Invalid object");
  } catch {
    return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: "Webhook storage is not configured." }, { status: 500 });
  const admin = createAdminClient();
  const { data: priorDelivery, error: priorError } = await admin.from("shopify_webhook_events")
    .select("processing_status").eq("shop_domain", shop).eq("delivery_id", deliveryId).maybeSingle();
  if (priorError) return NextResponse.json({ error: "Webhook receipt could not be checked." }, { status: 500 });
  if (priorDelivery && ["processed", "ignored"].includes(priorDelivery.processing_status)) {
    return NextResponse.json({ received: true, duplicate: true });
  }
  if (priorDelivery) {
    await admin.from("shopify_webhook_events").update({ processing_status: "received" })
      .eq("shop_domain", shop).eq("delivery_id", deliveryId);
  } else {
    const { error: deliveryError } = await admin.from("shopify_webhook_events").insert({
      shop_domain: shop, delivery_id: deliveryId, topic, processing_status: "received"
    });
    if (deliveryError?.code !== "23505" && deliveryError) return NextResponse.json({ error: "Webhook receipt could not be recorded." }, { status: 500 });
  }

  try {
    const { data: installation } = await admin.from("shopify_installations")
      .select("id,tenant_id,encrypted_access_token,api_version,shopify_shop_gid")
      .eq("shop_domain", shop).eq("status", "active").maybeSingle();

    if (topic === "app/uninstalled") {
      await admin.from("shopify_orders").delete().eq("shop_domain", shop);
      await admin.from("shopify_installations").update({
        status: "uninstalled", encrypted_access_token: "revoked", uninstalled_at: new Date().toISOString()
      }).eq("shop_domain", shop);
      await admin.from("shopify_billing_subscriptions").update({ status: "cancelled", confirmation_url: null, updated_at: new Date().toISOString() }).eq("shop_domain", shop);
    } else if (topic === "shop/redact") {
      // Shopify's shop redaction request requires removal of all shop-linked records,
      // including operational webhook receipt metadata.
      await admin.from("shopify_orders").delete().eq("shop_domain", shop);
      await admin.from("shopify_installations").delete().eq("shop_domain", shop);
      await admin.from("shopify_billing_subscriptions").delete().eq("shop_domain", shop);
      await admin.from("shopify_webhook_events").delete().eq("shop_domain", shop);
    } else if (topic === "app_subscriptions/update") {
      if (!installation?.shopify_shop_gid) throw new Error("Shopify store identity is missing");
      const active = await fetchShopifyAppPricingSubscription(installation.shopify_shop_gid);
      const planKey = active ? mapShopifyPlan(active.items) : "free";
      const { error } = await admin.from("shopify_billing_subscriptions").upsert({
        tenant_id: installation.tenant_id,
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
      if (error) throw error;
    } else if (topic === "orders/create" || topic === "orders/updated") {
      if (!installation) throw new Error("No active Shopify installation found");
      const orderPayload = payload as OrderPayload;
      const orderId = orderPayload.admin_graphql_api_id || (orderPayload.id ? `gid://shopify/Order/${orderPayload.id}` : "");
      if (!orderId) throw new Error("Order ID missing");
      const token = decryptShopifyToken(installation.encrypted_access_token);
      const order = await loadOrder(shop, token, orderId, installation.api_version);
      if (order) {
        // Atomically serialize the order upsert and monthly quota charge.
        // Concurrent webhook deliveries for the same order are therefore charged once.
        const { error } = await admin.rpc("upsert_shopify_order_with_quota", {
          p_tenant_id: installation.tenant_id,
          p_shop_domain: shop,
          p_shopify_order_gid: order.id,
          p_order_name: order.name,
          p_currency: order.totalPriceSet.shopMoney.currencyCode,
          p_total_amount: Number(order.totalPriceSet.shopMoney.amount),
          p_financial_status: order.displayFinancialStatus,
          p_created_at_shopify: order.createdAt,
          p_updated_at_shopify: order.updatedAt
        });
        if (error?.code === "54000") {
          await admin.from("shopify_webhook_events").update({ processing_status: "ignored", processed_at: new Date().toISOString() })
            .eq("shop_domain", shop).eq("delivery_id", deliveryId);
          return NextResponse.json({ received: true, quotaLimitReached: true });
        }
        if (error) throw new Error("Shopify order could not be saved or its quota checked safely.");
        await admin.from("shopify_installations").update({ last_order_sync_at: new Date().toISOString() }).eq("id", installation.id);
      }
    } else if (topic === "customers/data_request" || topic === "customers/redact") {
      // LeadScope deliberately does not fetch or persist Shopify customer PII.
    } else {
      await admin.from("shopify_webhook_events").update({ processing_status: "ignored", processed_at: new Date().toISOString() })
        .eq("shop_domain", shop).eq("delivery_id", deliveryId);
      return NextResponse.json({ received: true, ignored: true });
    }

    await admin.from("shopify_webhook_events").update({ processing_status: "processed", processed_at: new Date().toISOString() })
      .eq("shop_domain", shop).eq("delivery_id", deliveryId);
    return NextResponse.json({ received: true });
  } catch {
    await admin.from("shopify_webhook_events").update({ processing_status: "failed" })
      .eq("shop_domain", shop).eq("delivery_id", deliveryId);
    return NextResponse.json({ error: "Webhook processing failed; Shopify can retry this delivery." }, { status: 500 });
  }
}
