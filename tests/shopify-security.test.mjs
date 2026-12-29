import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  safeEqual,
  validShopDomain,
  createOAuthState,
  verifyShopifyQuery,
  verifyShopifyWebhook,
  encryptShopifyToken,
  decryptShopifyToken
} from "../lib/shopify/security.ts";

const secret = "test-shopify-secret";

test("shop domain validation accepts canonical myshopify domains only", () => {
  assert.equal(validShopDomain("demo-store.myshopify.com"), true);
  assert.equal(validShopDomain("DEMO-STORE.myshopify.com"), true);
  assert.equal(validShopDomain("https://demo-store.myshopify.com"), false);
  assert.equal(validShopDomain("demo-store.example.com"), false);
  assert.equal(validShopDomain("demo_store.myshopify.com"), false);
  assert.equal(validShopDomain("-demo.myshopify.com"), false);
});

test("safeEqual compares equal values and rejects mismatched lengths", () => {
  assert.equal(safeEqual("same", "same"), true);
  assert.equal(safeEqual("same", "samf"), false);
  assert.equal(safeEqual("same", "same-longer"), false);
});

test("OAuth state is a fresh 256-bit hex value", () => {
  const first = createOAuthState();
  const second = createOAuthState();
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, second);
});

test("OAuth query HMAC validates canonical parameters and rejects tampering", () => {
  const params = new URLSearchParams({ shop: "demo-store.myshopify.com", timestamp: "1700000000", code: "one-time-code" });
  const message = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&");
  params.set("hmac", createHmac("sha256", secret).update(message).digest("hex"));
  assert.equal(verifyShopifyQuery(params, secret), true);
  params.set("code", "tampered");
  assert.equal(verifyShopifyQuery(params, secret), false);
});

test("webhook HMAC validates the exact raw body", () => {
  const body = JSON.stringify({ id: 123, topic: "orders/create" });
  const signature = createHmac("sha256", secret).update(body, "utf8").digest("base64");
  assert.equal(verifyShopifyWebhook(body, signature, secret), true);
  assert.equal(verifyShopifyWebhook(body + " ", signature, secret), false);
  assert.equal(verifyShopifyWebhook(body, null, secret), false);
});

test("Shopify access tokens encrypt and decrypt with authenticated encryption", () => {
  process.env.SHOPIFY_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  const token = "shpat_sensitive_test_token";
  const encrypted = encryptShopifyToken(token);
  assert.notEqual(encrypted, token);
  assert.equal(decryptShopifyToken(encrypted), token);
  const [iv, tag, ciphertext] = encrypted.split(".");
  const altered = Buffer.from(ciphertext, "base64");
  altered[0] ^= 1;
  assert.throws(() => decryptShopifyToken([iv, tag, altered.toString("base64")].join(".")));
});

test("token encryption rejects a missing or malformed key", () => {
  delete process.env.SHOPIFY_TOKEN_ENCRYPTION_KEY;
  assert.throws(() => encryptShopifyToken("token"), /not configured/);
  process.env.SHOPIFY_TOKEN_ENCRYPTION_KEY = Buffer.from("too-short").toString("base64");
  assert.throws(() => encryptShopifyToken("token"), /32-byte key/);
});
