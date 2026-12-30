import test from "node:test";
import assert from "node:assert/strict";
import { SHOPIFY_REQUIRED_WEBHOOK_TOPICS } from "../lib/shopify/webhooks.ts";

test("LeadScope registers all required shop-specific Shopify lifecycle and order webhooks", () => {
  assert.deepEqual(SHOPIFY_REQUIRED_WEBHOOK_TOPICS, [
    "ORDERS_CREATE",
    "ORDERS_UPDATED",
    "APP_UNINSTALLED",
    "APP_SUBSCRIPTIONS_UPDATE"
  ]);
});
