import test from "node:test";
import assert from "node:assert/strict";
import {
  getShopifyTokenMaintenanceCutoffs,
  SHOPIFY_ACCESS_TOKEN_REFRESH_WINDOW_MS,
  SHOPIFY_REFRESH_TOKEN_REFRESH_WINDOW_MS
} from "../lib/shopify/token-maintenance.ts";

test("Shopify maintenance selects access tokens before their one-hour expiry", () => {
  const now = Date.parse("2026-12-30T10:00:00.000Z");
  const cutoffs = getShopifyTokenMaintenanceCutoffs(now);
  assert.equal(cutoffs.now, "2026-12-30T10:00:00.000Z");
  assert.equal(cutoffs.accessTokenBefore, "2026-12-30T10:20:00.000Z");
  assert.equal(SHOPIFY_ACCESS_TOKEN_REFRESH_WINDOW_MS, 20 * 60 * 1000);
});

test("Shopify maintenance also rotates refresh tokens nearing their 90-day lifetime", () => {
  const now = Date.parse("2026-12-30T10:00:00.000Z");
  const cutoffs = getShopifyTokenMaintenanceCutoffs(now);
  assert.equal(cutoffs.refreshTokenBefore, "2027-01-13T10:00:00.000Z");
  assert.equal(SHOPIFY_REFRESH_TOKEN_REFRESH_WINDOW_MS, 14 * 24 * 60 * 60 * 1000);
});
