import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Shopify order sync accepts an active paid Shopify or workspace subscription before requesting an access token", async () => {
  const source = await readFile(new URL("../app/api/shopify/sync/route.ts", import.meta.url), "utf8");
  const billingQuery = source.indexOf('from("shopify_billing_subscriptions")');
  const workspaceBillingQuery = source.indexOf('from("workspace_subscriptions")');
  const paidPlanGuard = source.indexOf("if (!paidPlanActive)");
  const tokenRequest = source.indexOf("getShopifyAccessToken(installation.id)");
  const shopifyFetch = source.indexOf("fetch(`https://${shop}/admin/api/");
  assert.ok(billingQuery >= 0, "sync route must read the store's Shopify billing subscription");
  assert.ok(workspaceBillingQuery > billingQuery, "sync route must fall back to workspace billing");
  assert.ok(paidPlanGuard > workspaceBillingQuery, "paid-plan guard must follow both billing lookups");
  assert.ok(tokenRequest > paidPlanGuard, "paid-plan guard must run before token retrieval");
  assert.ok(shopifyFetch > paidPlanGuard, "paid-plan guard must run before Shopify API requests");
  assert.match(source, /billing\?\.status === "active"/);
  assert.match(source, /\.in\("status", \["active", "trialing"\]\)/);
  assert.match(source, /\["starter", "growth", "scale"\]/);
  assert.match(source, /SHOPIFY_PAID_PLAN_REQUIRED/);
  assert.match(source, /status: 403/);
  assert.match(source, /billingError/);
  assert.match(source, /workspaceBillingError/);
});
