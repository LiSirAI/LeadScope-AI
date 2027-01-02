import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Shopify billing never silently substitutes guessed paid-plan handles", async () => {
  const source = await readFile(new URL("../lib/shopify/partner.ts", import.meta.url), "utf8");
  assert.match(source, /SHOPIFY_PLAN_HANDLE_STARTER"\) \|\| ""/);
  assert.match(source, /SHOPIFY_PLAN_HANDLE_GROWTH"\) \|\| ""/);
  assert.match(source, /SHOPIFY_PLAN_HANDLE_SCALE"\) \|\| ""/);
  assert.match(source, /if \(handle && items\.some/);
  assert.match(source, /Object\.values\(getPlanHandles\(\)\)\.filter\(Boolean\)/);
  assert.doesNotMatch(source, /SHOPIFY_PLAN_HANDLE_(?:STARTER|GROWTH|SCALE)"\) \|\| "(?:starter|growth|scale)"/);
});

test("Shopify Partner API requires an explicit validated API version", async () => {
  const source = await readFile(new URL("../lib/shopify/partner.ts", import.meta.url), "utf8");
  assert.match(source, /SHOPIFY_PARTNER_API_VERSION"\) \|\| ""/);
  assert.match(source, /!\^\\d\{4\}-\\d\{2\}\$?\.test\(version\)/);
  assert.doesNotMatch(source, /SHOPIFY_PARTNER_API_VERSION"\) \|\| "2026-10"/);
});
