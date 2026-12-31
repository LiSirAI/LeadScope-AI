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

test("Webhook registration reports per-topic failures without blocking unrelated topics", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../lib/shopify/webhooks.ts", import.meta.url), "utf8");
  assert.match(source, /failedTopics\.push\(/);
  assert.match(source, /for \(const topic of SHOPIFY_REQUIRED_WEBHOOK_TOPICS\)/);
});

test("Webhook order payload allowlist excludes customer personal data", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../lib/shopify/webhooks.ts", import.meta.url), "utf8");
  assert.match(source, /includeFields:\s*\["id",\s*"name",\s*"created_at",\s*"updated_at",\s*"financial_status",\s*"total_price",\s*"currency"\]/);
  assert.doesNotMatch(source, /includeFields:[^\]]*(?:email|phone|first_name|last_name|shipping_address|billing_address)/i);
});


test("Protected-data webhook gaps are reported as partial maintenance, not a token-maintenance HTTP failure", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/cron/shopify-token-maintenance/route.ts", import.meta.url), "utf8");
  assert.match(source, /webhookStatus:\s*webhookFailed\s*\?\s*"partial"\s*:\s*"ok"/);
  assert.match(source, /status:\s*refreshFailed\s*\?\s*500\s*:\s*200/);
});


test("Public lead capture reads server secrets from Cloudflare runtime bindings", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/leads/route.ts", import.meta.url), "utf8");
  assert.match(source, /import \{ getRuntimeSecret \} from "@\/lib\/cloudflare-env"/);
  assert.match(source, /getRuntimeSecret\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  assert.match(source, /getRuntimeSecret\("TURNSTILE_SECRET_KEY"\)/);
  assert.match(source, /getRuntimeSecret\("LEADSCOPE_RATE_LIMIT_SECRET"\)/);
  assert.doesNotMatch(source, /process\.env\.(?:SUPABASE_SERVICE_ROLE_KEY|TURNSTILE_SECRET_KEY|LEADSCOPE_RATE_LIMIT_SECRET)/);
});

test("Shopify order sync reads the Supabase service key from Cloudflare runtime bindings", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/shopify/sync/route.ts", import.meta.url), "utf8");
  assert.match(source, /import \{ getRuntimeSecret \} from "@\/lib\/cloudflare-env"/);
  assert.match(source, /getRuntimeSecret\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  assert.doesNotMatch(source, /process\.env\.SUPABASE_SERVICE_ROLE_KEY/);
});

test("Sources page reads server secrets from Cloudflare runtime bindings", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/sources/page.tsx", import.meta.url), "utf8");
  assert.match(source, /import \{ getRuntimeSecret \} from "@\/lib\/cloudflare-env"/);
  assert.match(source, /getRuntimeSecret\("SHOPIFY_API_KEY"\)/);
  assert.match(source, /getRuntimeSecret\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  assert.doesNotMatch(source, /SourceSetupTools|Customer enquiry form integration|Show tracking script|Show accept code|Show reject code/);
  assert.doesNotMatch(source, /process\.env\.(?:SHOPIFY_API_KEY|SHOPIFY_API_SECRET|SHOPIFY_TOKEN_ENCRYPTION_KEY|SUPABASE_SERVICE_ROLE_KEY|LEADSCOPE_RATE_LIMIT_SECRET)/);
});
test("Website tracking reads privileged and rate-limit secrets from Cloudflare runtime bindings", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/track/route.ts", import.meta.url), "utf8");
  assert.match(source, /getRuntimeSecret/);
  assert.match(source, /getRuntimeSecret\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  assert.match(source, /getRuntimeSecret\("LEADSCOPE_RATE_LIMIT_SECRET"\)/);
  assert.doesNotMatch(source, /process\.env\.(?:SUPABASE_SERVICE_ROLE_KEY|LEADSCOPE_RATE_LIMIT_SECRET)/);
});

test("Stripe billing routes read secret bindings at request time", async () => {
  const { readFile } = await import("node:fs/promises");
  const webhook = await readFile(new URL("../app/api/billing/webhook/route.ts", import.meta.url), "utf8");
  const checkout = await readFile(new URL("../app/api/billing/checkout/route.ts", import.meta.url), "utf8");
  const portal = await readFile(new URL("../app/api/billing/portal/route.ts", import.meta.url), "utf8");
  for (const source of [webhook, checkout, portal]) {
    assert.match(source, /getRuntimeSecret/);
    assert.doesNotMatch(source, /process\.env\.(?:STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET)/);
  }
  assert.match(checkout, /getRuntimeSecret/);
});

test("Consent withdrawal reads the Supabase service key from Cloudflare runtime bindings", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/track/withdraw/route.ts", import.meta.url), "utf8");
  assert.match(source, /import \{ getRuntimeSecret \} from "@\/lib\/cloudflare-env"/);
  assert.match(source, /getRuntimeSecret\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  assert.doesNotMatch(source, /process\.env\.SUPABASE_SERVICE_ROLE_KEY/);
});

test("Shopify billing routes and Partner API read server secrets from Worker bindings", async () => {
  const { readFile } = await import("node:fs/promises");
  const paths = [
    "../app/api/shopify/billing/cancel/route.ts",
    "../app/api/shopify/billing/return/route.ts",
    "../app/api/shopify/billing/status/route.ts",
    "../app/api/shopify/billing/subscribe/route.ts",
    "../lib/shopify/partner.ts"
  ];
  const sources = await Promise.all(paths.map((path) => readFile(new URL(path, import.meta.url), "utf8")));
  for (const source of sources) {
    assert.match(source, /getRuntimeSecret/);
    assert.doesNotMatch(source, /process\.env\.(?:SUPABASE_SERVICE_ROLE_KEY|SHOPIFY_PARTNER_ID|SHOPIFY_PARTNER_API_TOKEN|SHOPIFY_APP_GID|SHOPIFY_APP_HANDLE|SHOPIFY_PARTNER_API_VERSION|SHOPIFY_PLAN_HANDLE_)/);
  }
  assert.match(sources[0], /getRuntimeSecret\("SHOPIFY_PARTNER_API_TOKEN"\)/);
  assert.match(sources[4], /getRuntimeSecret\("SHOPIFY_PARTNER_API_TOKEN"\)/);
});


test("Shopify billing return authorizes the workspace administrator before Partner API access or privileged writes", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/shopify/billing/return/route.ts", import.meta.url), "utf8");
  const authIndex = source.indexOf("supabase.auth.getUser()");
  const adminClientIndex = source.indexOf("createAdminClient()");
  const membershipIndex = source.indexOf("tenant_members");
  const partnerIndex = source.indexOf("fetchShopifyAppPricingSubscription(");
  const writeIndex = source.indexOf(".from(\"shopify_billing_subscriptions\").upsert(");
  assert.ok(authIndex >= 0 && authIndex < adminClientIndex);
  assert.ok(membershipIndex > authIndex && membershipIndex < partnerIndex);
  assert.ok(partnerIndex < writeIndex);
  assert.match(source, /membership\.role/);
});


test("Shopify order sync checkpoints completed pages and resumes from the saved cursor", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/shopify/sync/route.ts", import.meta.url), "utf8");
  assert.match(source, /order_sync_cursor/);
  assert.match(source, /order_sync_lock_until/);
  assert.match(source, /A Shopify order sync is already running/);
  assert.match(source, /\.finally|finally \{/);
  assert.match(source, /installation\.order_sync_cursor \?\? null/);
  assert.match(source, /if \(quotaReached\) break/);
  assert.match(source, /update\(\{ order_sync_cursor: nextCursor \}\)/);
  assert.match(source, /if \(!nextCursor\) break/);
});


test("health diagnostics expose Shopify Partner configuration presence without exposing secret values", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/health/route.ts", import.meta.url), "utf8");
  for (const name of [
    "shopifyPartnerIdConfigured",
    "shopifyPartnerApiTokenConfigured",
    "shopifyAppGidConfigured",
    "shopifyAppHandleConfigured"
  ]) assert.match(source, new RegExp(name));
  assert.match(source, /getRuntimeSecret\("SHOPIFY_PARTNER_API_TOKEN"\)/);
  assert.match(source, /getRuntimeSecret\("SHOPIFY_APP_GID"\)/);
  assert.match(source, /getRuntimeSecret\("SHOPIFY_APP_HANDLE"\)/);
  assert.doesNotMatch(source, /shopifyPartnerApiTokenConfigured\s*:\s*getRuntimeSecret/);
});
