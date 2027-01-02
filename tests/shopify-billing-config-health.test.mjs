import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("health diagnostics expose all Shopify Partner billing configuration without secret values", async () => {
  const source = await readFile(new URL("../app/api/health/route.ts", import.meta.url), "utf8");
  for (const key of [
    "shopifyPartnerIdConfigured",
    "shopifyPartnerApiTokenConfigured",
    "shopifyAppGidConfigured",
    "shopifyAppHandleConfigured",
    "shopifyPartnerApiVersionConfigured",
    "shopifyStarterPlanHandleConfigured",
    "shopifyGrowthPlanHandleConfigured",
    "shopifyScalePlanHandleConfigured"
  ]) {
    assert.match(source, new RegExp(key));
  }
  assert.match(source, /SHOPIFY_PARTNER_API_VERSION/);
  assert.match(source, /SHOPIFY_PLAN_HANDLE_STARTER/);
  assert.match(source, /SHOPIFY_PLAN_HANDLE_GROWTH/);
  assert.match(source, /SHOPIFY_PLAN_HANDLE_SCALE/);
  assert.doesNotMatch(source, /return NextResponse\.json\([\s\S]*getRuntimeSecret\("SHOPIFY_PARTNER_API_TOKEN"\)/);
});

test("production deployment reports missing Shopify billing version and plan handles", async () => {
  const source = await readFile(new URL("../.github/workflows/deploy-cloudflare.yml", import.meta.url), "utf8");
  for (const key of [
    "shopifyPartnerApiVersionConfigured",
    "shopifyStarterPlanHandleConfigured",
    "shopifyGrowthPlanHandleConfigured",
    "shopifyScalePlanHandleConfigured"
  ]) {
    assert.match(source, new RegExp(key));
  }
});
