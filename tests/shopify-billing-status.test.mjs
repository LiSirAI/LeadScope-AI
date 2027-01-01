import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Shopify billing status verifies an active installation before returning cached subscription data", async () => {
  const source = await readFile(new URL("../app/api/shopify/billing/status/route.ts", import.meta.url), "utf8");
  const installationLookup = source.indexOf('from("shopify_installations")');
  const cacheLookup = source.indexOf('from("shopify_billing_subscriptions")');
  const cachedReturn = source.indexOf("cached: true");
  assert.ok(installationLookup >= 0, "active installation must be checked");
  assert.ok(cacheLookup > installationLookup, "installation verification must happen before billing cache lookup");
  assert.ok(cachedReturn > cacheLookup, "cached status must only be returned after installation verification");
  assert.match(source, /installationError/);
  assert.match(source, /eq\("status", "active"\)/);
  assert.match(source, /Shopify installation status could not be verified/);
});
