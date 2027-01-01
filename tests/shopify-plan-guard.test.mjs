import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Shopify order sync UI uses paid Shopify or workspace billing without changing Shopify App Pricing status", async () => {
  const page = await readFile(new URL("../app/sources/page.tsx", import.meta.url), "utf8");
  const sync = await readFile(new URL("../app/sources/shopify-sync.tsx", import.meta.url), "utf8");
  assert.match(page, /from\("workspace_subscriptions"\)/);
  assert.match(page, /workspaceBillingByTenant/);
  assert.match(page, /\["active", "trialing"\]/);
  assert.match(page, /sync_plan_key: billing\?\.status === "active" \? activePlan : workspacePlan/);
  assert.match(page, /canSyncOrders=\{shop\.sync_plan_key !== "free"\}/);
  assert.match(page, /currentPlan=\{shop\.plan_key \|\| "free"\}/);
  assert.match(sync, /if \(busy \|\| !canSyncOrders\) return/);
  assert.match(sync, /disabled=\{busy \|\| !canSyncOrders\}/);
  for (const phrase of [
    "Shopify order syncing is not included in the current plan",
    "Die Shopify-Bestellsynchronisierung ist im aktuellen Tarif nicht enthalten",
    "当前套餐不包含 Shopify 订单同步"
  ]) assert.ok(sync.includes(phrase), `Missing localized quota explanation: ${phrase}`);
});
