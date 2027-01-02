import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Shopify billing never silently substitutes guessed paid-plan handles", async () => {
  const source = await readFile(new URL("../lib/shopify/partner.ts", import.meta.url), "utf8");
  for (const plan of ["STARTER", "GROWTH", "SCALE"]) {
    assert.ok(source.includes(`SHOPIFY_PLAN_HANDLE_${plan}") || ""`));
  }
  assert.ok(source.includes("if (handle && items.some"));
  assert.ok(source.includes("Object.values(getPlanHandles()).filter(Boolean)"));
  assert.doesNotMatch(source, /SHOPIFY_PLAN_HANDLE_(?:STARTER|GROWTH|SCALE)"\) \|\| "(?:starter|growth|scale)"/);
});

test("Shopify Partner API requires an explicit validated API version", async () => {
  const source = await readFile(new URL("../lib/shopify/partner.ts", import.meta.url), "utf8");
  assert.ok(source.includes('SHOPIFY_PARTNER_API_VERSION") || ""'));
  assert.ok(source.includes("!/^\\d{4}-\\d{2}$/.test(version)"));
  assert.doesNotMatch(source, /SHOPIFY_PARTNER_API_VERSION"\) \|\| "2026-10"/);
});
