import test from "node:test";
import assert from "node:assert/strict";
import { SHOPIFY_REQUIRED_WEBHOOK_TOPICS } from "../lib/shopify/webhooks.ts";

test("LeadScope registers all required shop-specific Shopify lifecycle and order webhooks", () => {
  assert.deepEqual(SHOPIFY_REQUIRED_WEBHOOK_TOPICS, [
    "ORDERS_CREATE",
    "ORDERS_UPDATED",
    "APP_UNINSTALLED",
    "APP_SUBSCRIPTIONS_UPDATE",
    "CUSTOMERS_DATA_REQUEST",
    "CUSTOMERS_REDACT",
    "SHOP_REDACT"
  ]);
});

test("Webhook registration reports per-topic failures without blocking unrelated topics", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../lib/shopify/webhooks.ts", import.meta.url), "utf8");
  assert.match(source, /failedTopics\.push\(/);
  assert.match(source, /for \(const topic of SHOPIFY_REQUIRED_WEBHOOK_TOPICS\)/);
});

test("Shopify order-only includeFields are not sent to lifecycle webhook topics", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../lib/shopify/webhooks.ts", import.meta.url), "utf8");
  assert.match(source, /topic === "ORDERS_CREATE" \|\| topic === "ORDERS_UPDATED"[\s\S]*?includeFields:/);
  assert.match(source, /includeFields:[\s\S]*?currency/);
  assert.ok(source.includes(": {})"), "lifecycle topics must omit order-only includeFields");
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
  assert.match(source, /signal: AbortSignal\.timeout\(8000\)/, "Turnstile verification must have a bounded network timeout");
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


test("Shopify uninstall revokes installation credentials, cancels billing and removes synced orders", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/shopify/webhooks/route.ts", import.meta.url), "utf8");
  const uninstall = source.slice(source.indexOf('if (topic === "app/uninstalled")'), source.indexOf('} else if (topic === "shop/redact")'));
  assert.match(uninstall, /from\("shopify_orders"\)\.delete\(\)\.eq\("shop_domain", shop\)/);
  assert.match(uninstall, /status: "uninstalled"/);
  assert.match(uninstall, /encrypted_access_token: "revoked"/);
  assert.match(uninstall, /encrypted_refresh_token: null/);
  assert.match(uninstall, /from\("shopify_billing_subscriptions"\)\.update\(/);
  assert.match(uninstall, /status: "cancelled"/);
});

test("Shopify shop redaction deletes every shop-linked operational record before acknowledging", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/shopify/webhooks/route.ts", import.meta.url), "utf8");
  const redaction = source.slice(source.indexOf('} else if (topic === "shop/redact")'), source.indexOf('} else if (topic === "app_subscriptions/update")'));
  for (const table of ["shopify_orders", "shopify_installations", "shopify_billing_subscriptions", "shopify_webhook_events"]) {
    assert.match(redaction, new RegExp('from\\("' + table + '"\\)\\.delete\\(\\)'));
  }
  assert.match(redaction, /if \(ordersError\) throw ordersError/);
  assert.match(redaction, /if \(installationError\) throw installationError/);
  assert.match(redaction, /if \(billingError\) throw billingError/);
  assert.match(redaction, /if \(eventsError\) throw eventsError/);
  assert.match(redaction, /return NextResponse\.json\(\{ received: true, redacted: true \}\)/);
});

test("Shopify customer privacy requests are handled without persisting customer PII", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/shopify/webhooks/route.ts", import.meta.url), "utf8");
  assert.match(source, /topic === "customers\/data_request" \|\| topic === "customers\/redact"/);
  assert.match(source, /does not fetch or persist Shopify customer PII/);
  assert.doesNotMatch(source, /from\("shopify_customers"\)/);
});

test("Shopify webhook receipts are claimed before side effects and completed only after processing", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/shopify/webhooks/route.ts", import.meta.url), "utf8");
  const claimIndex = source.indexOf('admin.rpc("claim_shopify_webhook_delivery"');
  const sideEffectIndex = source.indexOf('if (topic === "app/uninstalled")');
  const processedIndex = source.indexOf('processing_status: "processed"');
  assert.ok(claimIndex >= 0 && claimIndex < sideEffectIndex);
  assert.ok(processedIndex > sideEffectIndex);
  assert.match(source, /if \(claim === "processed"\)/);
  assert.match(source, /if \(claim === "in_progress"\)/);
  assert.match(source, /processing_status: "failed"/);
});

test("Shopify quota-blocked webhook orders remain recoverable after a paid upgrade", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/shopify/webhooks/route.ts", import.meta.url), "utf8");
  const quota = source.slice(source.indexOf('if (error?.code === "54000")'), source.indexOf('if (error) throw new Error("Shopify order could not be saved or its quota checked safely.")'));
  const cursorReset = quota.indexOf('.update({ order_sync_cursor: null })');
  const ignoredReceipt = quota.indexOf('processing_status: "ignored"');
  assert.ok(cursorReset >= 0 && ignoredReceipt > cursorReset);
  assert.ok(quota.includes("if (cursorError) throw cursorError;"));
  assert.match(quota, /order_sync_lock_until\.is\.null,order_sync_lock_until\.lt/);
  assert.match(quota, /if \(!cursorReset\) throw new Error/);
  assert.match(quota, /quotaLimitReached: true/);
  const sync = await readFile(new URL("../app/api/shopify/sync/route.ts", import.meta.url), "utf8");
  assert.ok(sync.includes("let after: string | null = installation.order_sync_cursor ?? null;"));
});

test("Shopify OAuth callback restores an expired app session before exchanging the one-time authorization code", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/shopify/callback/route.ts", import.meta.url), "utf8");
  const sessionCheck = source.indexOf("sessionClient.auth.getUser()");
  const tokenExchange = source.indexOf("/admin/oauth/access_token");
  assert.ok(sessionCheck >= 0 && sessionCheck < tokenExchange, "session must be checked before consuming the Shopify authorization code");
  assert.match(source, /searchParams.set\("next", request.nextUrl.pathname \+ request.nextUrl.search\)/);
  const unauthenticated = source.slice(source.indexOf("if (!user)"), source.indexOf("const { data: membership }"));
  assert.match(unauthenticated, /return NextResponse.redirect\(login\)/);
  assert.doesNotMatch(unauthenticated, /clearState\(\)/, "OAuth state cookies must survive the login redirect");
  assert.match(source, /if \(!membership \|\| !\["owner", "admin"\]\.includes\(membership\.role\)\)/);
});


test("Shopify webhook failures persist allowlisted diagnostic codes without raw error details", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/shopify/webhooks/route.ts", import.meta.url), "utf8");
  const migration = await readFile(new URL("../supabase/migrations/20270101080000_shopify_webhook_failure_codes.sql", import.meta.url), "utf8");
  assert.match(source, /processing_error_code: "processing_error"/);
  assert.match(source, /processing_error_code: "quota_limit_reached"/);
  assert.match(source, /processing_error_code: "unsupported_topic"/);
  assert.match(source, /processing_error_code: null/);
  assert.match(migration, /processing_error_code in \([\s\S]*'processing_error'[\s\S]*'quota_limit_reached'[\s\S]*'unsupported_topic'/);
  assert.doesNotMatch(source, /processing_error_code:\s*(?:error\.message|rawBody|JSON\.stringify)/);
});


test("health diagnostics expose Turnstile secret presence without exposing its value", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/health/route.ts", import.meta.url), "utf8");
  assert.match(source, /turnstileSecretConfigured/);
  assert.match(source, /getRuntimeSecret\("TURNSTILE_SECRET_KEY"\)/);
  assert.match(source, /checks:\s*\{[\s\S]*?\bturnstileSecretConfigured\s*,/);
  assert.doesNotMatch(source, /turnstileSecretConfigured\s*:\s*getRuntimeSecret/);
});


test("deployment health verification warns when Turnstile or Shopify Partner billing configuration is missing", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../.github/workflows/deploy-cloudflare.yml", import.meta.url), "utf8");
  for (const key of ["turnstileSecretConfigured", "shopifyPartnerIdConfigured", "shopifyPartnerApiTokenConfigured", "shopifyAppGidConfigured", "shopifyAppHandleConfigured"]) {
    assert.match(source, new RegExp(key));
  }
  assert.match(source, /Feature configuration missing:/);
});
