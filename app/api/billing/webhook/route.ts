import { NextRequest, NextResponse } from "next/server";
import { verifyStripeSignature } from "@/lib/stripe/security";
import { createAdminClient } from "@/lib/supabase/admin";
import { readLimitedBody } from "@/lib/read-limited-body";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } };

export async function POST(request: NextRequest) {
  const secret = getRuntimeSecret("STRIPE_WEBHOOK_SECRET");
  if (!secret) return NextResponse.json({ error: "Stripe webhook is not configured." }, { status: 500 });
  const bodyRead = await readLimitedBody(request, 1_000_000);
  if (!bodyRead.ok) {
    return NextResponse.json(
      { error: bodyRead.reason === "too_large" ? "Stripe event payload is too large." : "Stripe event payload could not be read." },
      { status: bodyRead.reason === "too_large" ? 413 : 400 }
    );
  }
  const raw = bodyRead.body;
  if (!verifyStripeSignature(raw, request.headers.get("stripe-signature"), secret)) {
    return NextResponse.json({ error: "Invalid Stripe signature." }, { status: 401 });
  }
  let event: StripeEvent;
  try { event = JSON.parse(raw) as StripeEvent; } catch { return NextResponse.json({ error: "Invalid event JSON." }, { status: 400 }); }
  if (
    typeof event.id !== "string" || !event.id ||
    typeof event.type !== "string" || !event.type ||
    !event.data || typeof event.data !== "object" ||
    !event.data.object || typeof event.data.object !== "object" ||
    Array.isArray(event.data.object)
  ) return NextResponse.json({ error: "Invalid Stripe event." }, { status: 400 });

  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) return NextResponse.json({ error: "Billing storage is not configured." }, { status: 500 });
  const admin = createAdminClient();
  const { data: claim, error: claimError } = await admin.rpc("claim_stripe_webhook_event", {
    p_event_id: event.id,
    p_event_type: event.type
  });
  if (claimError) return NextResponse.json({ error: "Event receipt could not be claimed safely." }, { status: 500 });
  if (claim === "processed") return NextResponse.json({ received: true, duplicate: true });
  if (claim === "in_progress") return NextResponse.json({ error: "Event is already being processed; retry delivery." }, { status: 503 });
  if (claim !== "claimed") return NextResponse.json({ error: "Event processing claim was not acquired." }, { status: 500 });

  const object = event.data.object;
  const metadata = (object.metadata || {}) as Record<string, string>;
  const tenantId = metadata.tenant_id || (object.client_reference_id as string | undefined) || "";
  const customerId = typeof object.customer === "string" ? object.customer : null;
  const invoiceParent = object.parent as { subscription_details?: { subscription?: string } } | undefined;
  const subscriptionId = typeof object.id === "string" && event.type.startsWith("customer.subscription.") ? object.id : (typeof object.subscription === "string" ? object.subscription : invoiceParent?.subscription_details?.subscription || null);
  const planKey = metadata.plan_key && ["starter","growth","scale"].includes(metadata.plan_key) ? metadata.plan_key : null;

  try {
    if (event.type === "checkout.session.completed" && tenantId) {
      // Checkout completion is not the authoritative subscription lifecycle event:
      // delayed payment methods can complete checkout before funds are settled.
      // Link identifiers only; customer.subscription.* controls entitlement status.
      const { error } = await admin.from("workspace_subscriptions").update({
        billing_provider: "stripe",
        stripe_customer_id: customerId,
        stripe_subscription_id: subscriptionId,
        updated_at: new Date().toISOString()
      }).eq("tenant_id", tenantId);
      if (error) throw error;
    } else if (event.type.startsWith("customer.subscription.") && tenantId) {
      if (!planKey) throw new Error("Stripe subscription metadata is missing a valid LeadScope plan key");
      const status = String(object.status || "incomplete");
      const safeStatus = ["trialing","active","past_due","canceled","incomplete","unpaid"].includes(status) ? status : "incomplete";
      const epoch = (value: unknown) => typeof value === "number" ? new Date(value * 1000).toISOString() : null;
      const { error } = await admin.from("workspace_subscriptions").upsert({
        tenant_id: tenantId, plan_key: planKey, status: safeStatus, billing_provider: "stripe",
        stripe_customer_id: customerId, stripe_subscription_id: subscriptionId,
        current_period_start: epoch(object.current_period_start),
        current_period_end: epoch(object.current_period_end),
        cancel_at_period_end: Boolean(object.cancel_at_period_end),
        updated_at: new Date().toISOString()
      }, { onConflict: "tenant_id" });
      if (error) throw error;
    } else if (event.type === "invoice.payment_failed" && subscriptionId) {
      // A late invoice failure must not resurrect a subscription already cancelled.
      const { error } = await admin.from("workspace_subscriptions")
        .update({ status: "past_due", updated_at: new Date().toISOString() })
        .eq("stripe_subscription_id", subscriptionId)
        .neq("status", "canceled");
      if (error) throw error;
    }
    const { error: processedError } = await admin.from("stripe_webhook_events").update({ processed_at: new Date().toISOString(), processing_started_at: null }).eq("event_id", event.id);
    if (processedError) throw processedError;
    return NextResponse.json({ received: true });
  } catch {
    await admin.from("stripe_webhook_events").update({ processing_started_at: null }).eq("event_id", event.id);
    return NextResponse.json({ error: "Stripe event processing failed; delivery may be retried." }, { status: 500 });
  }
}
