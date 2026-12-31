import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyStripeSignature } from "../lib/stripe/security.ts";

const secret = "stripe-webhook-test-secret";
const now = 1_800_000_000;
const body = JSON.stringify({ id: "evt_test_123", type: "invoice.paid" });

function signature(timestamp = now, payload = body, key = secret) {
  return createHmac("sha256", key).update(String(timestamp) + "." + payload, "utf8").digest("hex");
}

test("accepts a valid Stripe v1 signature over the exact raw body", () => {
  const header = `t=${now},v1=${signature()}`;
  assert.equal(verifyStripeSignature(body, header, secret, now), true);
});

test("rejects a signature when the raw body is changed", () => {
  const header = `t=${now},v1=${signature()}`;
  assert.equal(verifyStripeSignature(body + " ", header, secret, now), false);
});

test("rejects missing headers, secrets and signatures", () => {
  assert.equal(verifyStripeSignature(body, null, secret, now), false);
  assert.equal(verifyStripeSignature(body, `t=${now}`, secret, now), false);
  assert.equal(verifyStripeSignature(body, `t=${now},v1=${signature()}`, "", now), false);
});

test("rejects timestamps outside the tolerance window", () => {
  assert.equal(verifyStripeSignature(body, `t=${now - 301},v1=${signature(now - 301)}`, secret, now), false);
  assert.equal(verifyStripeSignature(body, `t=${now + 301},v1=${signature(now + 301)}`, secret, now), false);
});

test("rejects malformed, unsafe and duplicate timestamps", () => {
  assert.equal(verifyStripeSignature(body, "t=not-a-number,v1=" + signature(), secret, now), false);
  assert.equal(verifyStripeSignature(body, "t=9999999999999,v1=" + signature(), secret, now), false);
  assert.equal(verifyStripeSignature(body, `t=${now},t=${now},v1=${signature()}`, secret, now), false);
});

test("accepts any valid v1 signature among multiple candidates", () => {
  const header = `t=${now},v1=${"0".repeat(64)},v1=${signature()}`;
  assert.equal(verifyStripeSignature(body, header, secret, now), true);
});

test("rejects malformed v1 signatures", () => {
  assert.equal(verifyStripeSignature(body, `t=${now},v1=abc`, secret, now), false);
  assert.equal(verifyStripeSignature(body, `t=${now},v1=${"z".repeat(64)}`, secret, now), false);
});


test("Stripe webhook claims event IDs before billing writes and acknowledges processed duplicates", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/billing/webhook/route.ts", import.meta.url), "utf8");
  const claim = source.indexOf('admin.rpc("claim_stripe_webhook_event"');
  const billingWrite = source.indexOf('admin.from("workspace_subscriptions")');
  assert.ok(claim >= 0 && claim < billingWrite);
  assert.match(source, /claim === "processed"[\s\S]*?duplicate: true/);
  assert.match(source, /claim === "in_progress"[\s\S]*?status: 503/);
  assert.match(source, /claim !== "claimed"/);
});

test("Stripe subscription lifecycle events, not checkout completion, control paid entitlements", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/billing/webhook/route.ts", import.meta.url), "utf8");
  const checkoutStart = source.indexOf('event.type === "checkout.session.completed"');
  const lifecycleStart = source.indexOf('event.type.startsWith("customer.subscription.")', checkoutStart);
  const failureStart = source.indexOf('event.type === "invoice.payment_failed"', lifecycleStart);
  assert.ok(checkoutStart >= 0 && lifecycleStart > checkoutStart && failureStart > lifecycleStart);
  const checkout = source.slice(checkoutStart, lifecycleStart);
  const lifecycle = source.slice(lifecycleStart, failureStart);
  assert.match(checkout, /billing_provider: "stripe"/);
  assert.doesNotMatch(checkout, /status:/);
  assert.match(lifecycle, /status: safeStatus/);
  assert.match(lifecycle, /plan_key: planKey/);
  assert.match(lifecycle, /cancel_at_period_end: Boolean\(object.cancel_at_period_end\)/);
  assert.match(lifecycle, /\["trialing","active","past_due","canceled","incomplete","unpaid"\]/);
});

test("Late Stripe payment failures cannot reactivate a canceled subscription", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/billing/webhook/route.ts", import.meta.url), "utf8");
  const failure = source.slice(source.indexOf('event.type === "invoice.payment_failed"'));
  assert.match(failure, /status: "past_due"/);
  assert.match(failure, /\.neq\("status", "canceled"\)/);
});

test("Stripe checkout and portal are restricted to workspace owners and admins", async () => {
  const { readFile } = await import("node:fs/promises");
  const checkout = await readFile(new URL("../app/api/billing/checkout/route.ts", import.meta.url), "utf8");
  const portal = await readFile(new URL("../app/api/billing/portal/route.ts", import.meta.url), "utf8");
  for (const source of [checkout, portal]) {
    const auth = source.indexOf("supabase.auth.getUser()");
    const membership = source.indexOf('from("tenant_members")');
    const provider = source.indexOf('fetch("https://api.stripe.com/');
    assert.ok(auth >= 0 && membership > auth && provider > membership);
    assert.match(source, /\["owner","admin"\]/);
  }
});
