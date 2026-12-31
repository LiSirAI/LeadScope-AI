import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Shopify order sync is disabled unless an active paid Shopify subscription exists", async () => {
  const page = await readFile(new URL("../app/sources/page.tsx", import.meta.url), "utf8");
  const sync = await readFile(new URL("../app/sources/shopify-sync.tsx", import.meta.url), "utf8");
  assert.match(page, /billing\?\.status === "active" \? billing\.plan_key : "free"/);
  assert.match(page, /canSyncOrders=\{shop\.plan_key !== "free"\}/);
  assert.match(sync, /if \(busy \|\| !canSyncOrders\) return/);
  assert.match(sync, /disabled=\{busy \|\| !canSyncOrders\}/);
  for (const phrase of [
    "Shopify order syncing is not included in the current plan",
    "Die Shopify-Bestellsynchronisierung ist im aktuellen Tarif nicht enthalten",
    "当前套餐不包含 Shopify 订单同步"
  ]) assert.ok(sync.includes(phrase), `Missing localized quota explanation: ${phrase}`);
});
