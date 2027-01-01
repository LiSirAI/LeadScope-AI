import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readLimitedBody } from "@/lib/read-limited-body";
import { validShopDomain, verifyShopifyWebhook } from "@/lib/shopify/security";
import { fetchShopifyAppPricingSubscription, mapShopifyPlan, shopifyPlanHandle } from "@/lib/shopify/partner";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";

type OrderPayload = {
  id?: number | string;
  admin_graphql_api_id?: string;
  name?: string;
  created_at?: string;
  updated_at?: string;
  financial_status?: string | null;
  total_price?: string | number;
  currency?: string;
};

export async function POST(request: NextRequest) {
  const secret = getRuntimeSecret("SHOPIFY_API_SECRET");
  if (!secret) return NextResponse.json({ error: "Webhook verification is not configured." }, { status: 500 });

  const bodyRead = await readLimitedBody(request, 2_000_000);
  if (!bodyRead.ok) {
    return NextResponse.json(
      { error: bodyRead.reason === "too_large" ? "Webhook payload is too large." : "Webhook payload could not be read." },
      { status: bodyRead.reason === "too_large" ? 413 : 400 }
    );
  }
  const rawBody = bodyRead.body;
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
    if (!payload || Array.isArray(payload) || typeof payload !== "object") throw new Error("Invalid payload");
    if (!payload || Array.isArray(payload) || typeof payload !== "object") throw new Error("Invalid object");
  } catch {
    return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  }

  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) return NextResponse.json({ error: "Webhook storage is not configured." }, { status: 500 });
  const admin = createAdminClient();
  const { data: claim, error: claimError } = await admin.rpc("claim_shopify_webhook_delivery", {
    p_shop_domain: shop,
    p_delivery_id: deliveryId,
    p_topic: topic
  });
  if (claimError) return NextResponse.json({ error: "Webhook receipt could not be claimed safely." }, { status: 500 });
  if (claim === "processed") return NextResponse.json({ received: true, duplicate: true });
  if (claim === "in_progress") return NextResponse.json({ error: "Webhook delivery is already being processed; retry delivery." }, { status: 503 });
  if (claim !== "claimed") return NextResponse.json({ error: "Webhook processing claim was not acquired." }, { status: 500 });

  try {
    const { data: installation } = await admin.from("shopify_installations")
      .select("id,tenant_id,encrypted_access_token,api_version,shopify_shop_gid")
      .eq("shop_domain", shop).eq("status", "active").maybeSingle();

    if (topic === "app/uninstalled") {
      const { error: ordersError } = await admin.from("shopify_orders").delete().eq("shop_domain", shop);
      if (ordersError) throw ordersError;
      const { error: installationError } = await admin.from("shopify_installations").update({
        status: "uninstalled", encrypted_access_token: "revoked", encrypted_refresh_token: null,
        access_token_expires_at: null, refresh_token_expires_at: null, refresh_lock_until: null,
        uninstalled_at: new Date().toISOString()
      }).eq("shop_domain", shop);
      if (installationError) throw installationError;
      const { error: billingError } = await admin.from("shopify_billing_subscriptions").update({
        status: "cancelled", confirmation_url: null, updated_at: new Date().toISOString()
      }).eq("shop_domain", shop);
      if (billingError) throw billingError;
    } else if (topic === "shop/redact") {
      // Acknowledge Shopify's redaction request only after every shop-linked record
      // has been deleted successfully. A failed step returns 500 so Shopify can retry.
      const { error: ordersError } = await admin.from("shopify_orders").delete().eq("shop_domain", shop);
      if (ordersError) throw ordersError;
      const { error: installationError } = await admin.from("shopify_installations").delete().eq("shop_domain", shop);
      if (installationError) throw installationError;
      const { error: billingError } = await admin.from("shopify_billing_subscriptions").delete().eq("shop_domain", shop);
      if (billingError) throw billingError;
      const { error: eventsError } = await admin.from("shopify_webhook_events").delete().eq("shop_domain", shop);
      if (eventsError) throw eventsError;
      // The redaction request intentionally removes its own receipt after all shop data is erased.
      return NextResponse.json({ received: true, redacted: true });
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
      const orderId = orderPayload.admin_graphql_api_id ||
        (orderPayload.id ? `gid://shopify/Order/${orderPayload.id}` : "");
      const amount = Number(orderPayload.total_price);
      const currency = (orderPayload.currency || "").toUpperCase();
      if (!/^gid:\/\/shopify\/Order\/\d+$/.test(orderId) ||
          typeof orderPayload.name !== "string" || !orderPayload.name ||
          typeof orderPayload.created_at !== "string" || !Number.isFinite(Date.parse(orderPayload.created_at)) ||
          typeof orderPayload.updated_at !== "string" || !Number.isFinite(Date.parse(orderPayload.updated_at)) ||
          !Number.isFinite(amount) || amount < 0 || !/^[A-Z]{3}$/.test(currency)) {
        throw new Error("Shopify order webhook is missing required order fields");
      }
      // Shopify signs the complete order resource in the webhook body. Persist
      // only the minimum order fields needed for analytics; this avoids an extra
      // Admin API request and keeps webhook handling within Shopify's response window.
      const { error } = await admin.rpc("upsert_shopify_order_with_quota", {
        p_tenant_id: installation.tenant_id,
        p_shop_domain: shop,
        p_shopify_order_gid: orderId,
        p_order_name: orderPayload.name,
        p_currency: currency,
        p_total_amount: amount,
        p_financial_status: (orderPayload.financial_status || "").toUpperCase() || null,
        p_created_at_shopify: orderPayload.created_at,
        p_updated_at_shopify: orderPayload.updated_at
      });
      if (error?.code === "54000") {
        // The webhook is acknowledged to avoid endless Shopify retries, but the
        // order must remain recoverable after a paid-plan upgrade. Reset the
        // incremental cursor so the next authorized sync starts from the newest
        // orders and can replay this quota-blocked order idempotently.
        const cursorResetTime = new Date().toISOString();
        const { data: cursorReset, error: cursorError } = await admin.from("shopify_installations")
          .update({ order_sync_cursor: null })
          .eq("id", installation.id)
          .or(`order_sync_lock_until.is.null,order_sync_lock_until.lt.${cursorResetTime}`)
          .select("id")
          .maybeSingle();
        if (cursorError) throw cursorError;
        // Never let a quota webhook erase or race a cursor owned by a live sync.
        // Leave the delivery retryable; Shopify can retry once the sync lease expires.
        if (!cursorReset) throw new Error("Shopify order sync is active; quota recovery will retry after its lock expires.");
        const { error: receiptError } = await admin.from("shopify_webhook_events")
          .update({ processing_status: "ignored", processing_error_code: "quota_limit_reached", processed_at: new Date().toISOString(), processing_started_at: null })
          .eq("shop_domain", shop).eq("delivery_id", deliveryId);
        if (receiptError) throw receiptError;
        return NextResponse.json({ received: true, quotaLimitReached: true });
      }
      if (error) throw new Error("Shopify order could not be saved or its quota checked safely.");
      const { error: syncError } = await admin.from("shopify_installations")
        .update({ last_order_sync_at: new Date().toISOString() }).eq("id", installation.id);
      if (syncError) throw syncError;
    } else if (topic === "customers/data_request" || topic === "customers/redact") {
      // LeadScope deliberately does not fetch or persist Shopify customer PII.
    } else {
      const { error: receiptError } = await admin.from("shopify_webhook_events")
        .update({ processing_status: "ignored", processing_error_code: "unsupported_topic", processed_at: new Date().toISOString(), processing_started_at: null })
        .eq("shop_domain", shop).eq("delivery_id", deliveryId);
      if (receiptError) throw receiptError;
      return NextResponse.json({ received: true, ignored: true });
    }

    const { error: processedError } = await admin.from("shopify_webhook_events")
      .update({ processing_status: "processed", processing_error_code: null, processed_at: new Date().toISOString(), processing_started_at: null })
      .eq("shop_domain", shop).eq("delivery_id", deliveryId);
    if (processedError) throw processedError;
    return NextResponse.json({ received: true });
  } catch {
    await admin.from("shopify_webhook_events").update({ processing_status: "failed", processing_error_code: "processing_error", processing_started_at: null })
      .eq("shop_domain", shop).eq("delivery_id", deliveryId);
    return NextResponse.json({ error: "Webhook processing failed; Shopify can retry this delivery." }, { status: 500 });
  }
}
