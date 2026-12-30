import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyShopifyIdToken } from "../lib/shopify/id-token.ts";

const secret = "shopify-id-token-test-secret";
const clientId = "test-client-id";
const now = 1_800_000_000;
const baseClaims = {
  iss: "https://demo-store.myshopify.com/admin",
  dest: "https://demo-store.myshopify.com",
  aud: clientId,
  sub: "12345",
  sid: "session-123",
  jti: "token-uuid",
  exp: now + 60,
  nbf: now - 1,
  iat: now
};

function sign(claims = baseClaims, key = secret, alg = "HS256") {
  const header = Buffer.from(JSON.stringify({ alg, typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createHmac("sha256", key).update(header + "." + payload).digest("base64url");
  return header + "." + payload + "." + signature;
}

test("accepts a valid Shopify App Bridge ID token", () => {
  const claims = verifyShopifyIdToken(sign(), secret, clientId, now);
  assert.equal(claims?.sub, "12345");
  assert.equal(claims?.dest, "https://demo-store.myshopify.com");
  assert.equal(claims?.aud, clientId);
});

test("rejects missing token, secret or client ID", () => {
  const token = sign();
  assert.equal(verifyShopifyIdToken(null, secret, clientId, now), null);
  assert.equal(verifyShopifyIdToken(token, undefined, clientId, now), null);
  assert.equal(verifyShopifyIdToken(token, secret, undefined, now), null);
});

test("rejects malformed or non-compact JWT segments", () => {
  assert.equal(verifyShopifyIdToken("one.two", secret, clientId, now), null);
  assert.equal(verifyShopifyIdToken("one.two.three=", secret, clientId, now), null);
  assert.equal(verifyShopifyIdToken("one..three", secret, clientId, now), null);
});

test("rejects unsupported signing algorithms and invalid signatures", () => {
  assert.equal(verifyShopifyIdToken(sign(baseClaims, secret, "none"), secret, clientId, now), null);
  const token = sign();
  assert.equal(verifyShopifyIdToken(token.slice(0, -1) + (token.endsWith("a") ? "b" : "a"), secret, clientId, now), null);
});

test("rejects the wrong audience", () => {
  assert.equal(verifyShopifyIdToken(sign({ ...baseClaims, aud: "another-app" }), secret, clientId, now), null);
});

test("rejects expired tokens and tokens that are not yet valid", () => {
  assert.equal(verifyShopifyIdToken(sign({ ...baseClaims, exp: now }), secret, clientId, now), null);
  assert.equal(verifyShopifyIdToken(sign({ ...baseClaims, nbf: now + 1 }), secret, clientId, now), null);
});

test("rejects a future-issued token and malformed issued-at claim", () => {
  assert.equal(verifyShopifyIdToken(sign({ ...baseClaims, iat: now + 61 }), secret, clientId, now), null);
  assert.equal(verifyShopifyIdToken(sign({ ...baseClaims, iat: "not-a-number" }), secret, clientId, now), null);
});

test("rejects mismatched issuer and destination", () => {
  assert.equal(verifyShopifyIdToken(sign({ ...baseClaims, iss: "https://attacker.myshopify.com/admin" }), secret, clientId, now), null);
  assert.equal(verifyShopifyIdToken(sign({ ...baseClaims, dest: "https://demo-store.myshopify.com.attacker.net", iss: "https://demo-store.myshopify.com.attacker.net/admin" }), secret, clientId, now), null);
});

test("rejects non-HTTPS and non-Shopify destinations", () => {
  const http = "http://demo-store.myshopify.com";
  assert.equal(verifyShopifyIdToken(sign({ ...baseClaims, dest: http, iss: http + "/admin" }), secret, clientId, now), null);
  const external = "https://example.com";
  assert.equal(verifyShopifyIdToken(sign({ ...baseClaims, dest: external, iss: external + "/admin" }), secret, clientId, now), null);
  const nonstandardPort = "https://demo-store.myshopify.com:444";
  assert.equal(verifyShopifyIdToken(sign({ ...baseClaims, dest: nonstandardPort, iss: nonstandardPort + "/admin" }), secret, clientId, now), null);
});
