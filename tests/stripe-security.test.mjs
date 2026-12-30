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
