import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("quota-blocked Shopify webhook deliveries can be reclaimed after a plan upgrade", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20270101143000_retry_quota_blocked_shopify_webhooks.sql", import.meta.url), "utf8");
  assert.match(migration, /v_status = 'processed'[\s\S]*v_status = 'ignored'[\s\S]*v_error_code is distinct from 'quota_limit_reached'/);
  assert.match(migration, /processing_status = 'processing'[\s\S]*processing_error_code = null/);
  assert.match(migration, /revoke all on function public\.claim_shopify_webhook_delivery\(text,text,text\) from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.claim_shopify_webhook_delivery\(text,text,text\) to service_role/);
});

test("legacy ignored order receipts without error codes are backfilled for recovery", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20270101143000_retry_quota_blocked_shopify_webhooks.sql", import.meta.url), "utf8");
  assert.ok(migration.includes("update public.shopify_webhook_events"));
  assert.ok(migration.includes("processing_status = 'ignored'"));
  assert.ok(migration.includes("processing_error_code is null"));
  assert.ok(migration.includes("topic in ('orders/create', 'orders/updated')"));
});


test("non-quota ignored deliveries remain terminal and active claims retain the five-minute lease", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20270101143000_retry_quota_blocked_shopify_webhooks.sql", import.meta.url), "utf8");
  assert.match(migration, /v_status = 'ignored' and v_error_code is distinct from 'quota_limit_reached'/);
  assert.match(migration, /v_status = 'processing'[\s\S]*v_started_at > now\(\) - interval '5 minutes'/);
});

test("quota-blocked order webhook receipts remain explicitly recoverable", async () => {
  const route = await readFile(new URL("../app/api/shopify/webhooks/route.ts", import.meta.url), "utf8");
  const quota = route.slice(route.indexOf('if (error?.code === "54000")'), route.indexOf('if (error) throw new Error("Shopify order could not be saved or its quota checked safely.")'));
  assert.match(quota, /processing_status: "ignored", processing_error_code: "quota_limit_reached"/);
  assert.match(quota, /order_sync_cursor: null/);
});
