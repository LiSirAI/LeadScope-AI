import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Shopify order quota prefers an active Shopify subscription and falls back only when it is absent or inactive", async () => {
  const migration = await readFile(new URL("../supabase/phase11_shopify_app_billing.sql", import.meta.url), "utf8");
  const route = await readFile(new URL("../app/api/shopify/sync/route.ts", import.meta.url), "utf8");
  const fn = migration.slice(migration.indexOf("create or replace function public.consume_shopify_order_usage"));
  assert.match(fn, /shopify_billing_subscriptions[\s\S]*status='active'/);
  assert.match(fn, /if v_plan is null then[\s\S]*workspace_subscriptions[\s\S]*status in \('active','trialing'\)/);
  assert.match(fn, /when 'starter' then 1000 when 'growth' then 10000 when 'scale' then 100000 else 0/);
  assert.match(route, /An active Shopify subscription is authoritative/);
  assert.match(route, /if \(!billing \|\| billing\.status !== "active"\)/);
  assert.match(route, /SHOPIFY_PAID_PLAN_REQUIRED/);
});

test("Shopify order upsert serializes duplicate deliveries and charges quota only for a new order", async () => {
  const migration = await readFile(new URL("../supabase/phase14_atomic_shopify_order_quota.sql", import.meta.url), "utf8");
  const lock = migration.indexOf("pg_advisory_xact_lock");
  const existing = migration.indexOf("v_exists := found");
  const tenantGuard = migration.indexOf("Shopify order belongs to another workspace");
  const quota = migration.indexOf("consume_shopify_order_usage");
  const insert = migration.indexOf("on conflict(shop_domain, shopify_order_gid) do update");
  assert.ok(lock >= 0 && existing > lock && tenantGuard > existing && quota > tenantGuard && insert > quota);
  assert.match(migration, /if not v_exists then[\s\S]*consume_shopify_order_usage/);
  assert.match(migration, /if v_exists and v_existing_tenant <> p_tenant_id then[\s\S]*errcode = '42501'/);
  assert.match(migration, /on conflict\(shop_domain, shopify_order_gid\) do update/);
});

test("Shopify order sync requires owner/admin access and validates billing before token use", async () => {
  const route = await readFile(new URL("../app/api/shopify/sync/route.ts", import.meta.url), "utf8");
  const roleCheck = route.indexOf('["owner","admin"].includes(member.role)');
  const billingCheck = route.indexOf('from("shopify_billing_subscriptions")');
  const tokenUse = route.indexOf("getShopifyAccessToken(installation.id)");
  assert.ok(roleCheck > 0 && billingCheck > roleCheck && tokenUse > billingCheck);
  assert.match(route, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(route, /Cache-Control.*no-store/);
});

test("Shopify webhook delivery claims distinguish processed duplicates from active deliveries", async () => {
  const route = await readFile(new URL("../app/api/shopify/webhooks/route.ts", import.meta.url), "utf8");
  const migration = await readFile(new URL("../supabase/phase19_atomic_webhook_claims.sql", import.meta.url), "utf8");
  assert.match(route, /claim_shopify_webhook_delivery/);
  assert.match(route, /claim === "processed"[\s\S]*duplicate: true/);
  assert.match(route, /claim === "in_progress"[\s\S]*status: 503/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /processed/);
  assert.match(migration, /in_progress/);
});
