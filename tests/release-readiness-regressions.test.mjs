import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("OAuth callback verifies signed state and workspace admin membership before one-time code exchange", async () => {
  const text = await source("../app/api/shopify/callback/route.ts");
  const membership = text.indexOf('sessionClient.from("tenant_members")');
  const exchange = text.indexOf("/admin/oauth/access_token");
  assert.ok(text.includes("verifyShopifyQuery(params, secret)"));
  assert.ok(text.includes("safeEqual(state, expectedState)"));
  assert.ok(membership > 0 && membership < exchange);
  assert.match(text, /!\["owner", "admin"\]\.includes\(membership\.role\)/);
});

test("Shopify webhook HMAC is verified before any receipt is claimed", async () => {
  const text = await source("../app/api/shopify/webhooks/route.ts");
  const verification = text.indexOf("verifyShopifyWebhook(rawBody, hmac, secret)");
  const claim = text.indexOf('admin.rpc("claim_shopify_webhook_delivery"');
  assert.ok(verification >= 0 && claim > verification);
});

test("Shopify webhook duplicate and in-progress deliveries are handled explicitly", async () => {
  const text = await source("../app/api/shopify/webhooks/route.ts");
  assert.match(text, /claim === "processed"[\s\S]*?duplicate: true/);
  assert.match(text, /claim === "in_progress"[\s\S]*?status: 503/);
});

test("Shopify uninstall revokes stored tokens and cancels the shop subscription", async () => {
  const text = await source("../app/api/shopify/webhooks/route.ts");
  assert.match(text, /topic === "app\/uninstalled"[\s\S]*?encrypted_access_token: "revoked"/);
  assert.match(text, /encrypted_refresh_token: null/);
  assert.match(text, /shopify_billing_subscriptions"\)\.update\([\s\S]*?status: "cancelled"/);
});

test("Shopify shop-redact removes order, installation, billing and webhook records", async () => {
  const text = await source("../app/api/shopify/webhooks/route.ts");
  const redaction = text.slice(text.indexOf('topic === "shop/redact"'), text.indexOf('topic === "app_subscriptions/update"'));
  for (const table of ["shopify_orders", "shopify_installations", "shopify_billing_subscriptions", "shopify_webhook_events"]) {
    assert.ok(redaction.includes(`from("${table}")`), `redaction must remove ${table}`);
  }
});

test("Shopify billing subscribe endpoint restricts plan navigation to workspace owners and admins", async () => {
  const text = await source("../app/api/shopify/billing/subscribe/route.ts");
  assert.ok(text.indexOf('tenant_members') < text.indexOf('new URL('));
  assert.match(text, /!\["owner","admin"\]\.includes\(member\.role\)/);
  assert.match(text, /SHOPIFY_APP_HANDLE/);
});

test("Stripe checkout requires workspace admin rights and validates the returned checkout host", async () => {
  const text = await source("../app/api/billing/checkout/route.ts");
  assert.match(text, /tenant_members/);
  assert.match(text, /\["owner","admin"\]\.includes\(member\.role\)/);
  assert.match(text, /checkoutUrl\.hostname !== "checkout\.stripe\.com"/);
});

test("Stripe portal requires workspace admin rights and validates the returned portal host", async () => {
  const text = await source("../app/api/billing/portal/route.ts");
  assert.match(text, /tenant_members/);
  assert.match(text, /\["owner","admin"\]\.includes\(member\.role\)/);
  assert.match(text, /portalUrl\.hostname !== "billing\.stripe\.com"/);
});

test("Marketing draft CRUD is authenticated and tenant-scoped for reads, updates and deletes", async () => {
  const text = await source("../app/api/marketing-drafts/route.ts");
  assert.match(text, /supabase\.auth\.getUser\(\)/);
  assert.match(text, /\.eq\("tenant_id", access\.workspaceId\)/);
  assert.match(text, /\.eq\("id", id\)\.eq\("tenant_id", access\.workspaceId\)/);
  assert.match(text, /Cache-Control.*private, no-store/);
});

test("AI content generation validates workspace membership and refunds quota when cooldown blocks generation", async () => {
  const text = await source("../app/api/ai/marketing-content/route.ts");
  const membership = text.indexOf('from("tenant_members")');
  const reserve = text.indexOf('rpc("consume_workspace_usage"');
  const cooldown = text.indexOf('rpc("consume_ai_insight_slot"');
  assert.ok(membership >= 0 && reserve > membership && cooldown > reserve);
  assert.match(text, /if \(!slotAvailable\)[\s\S]*?refundUsage\(\)/);
});

test("Marketing draft DELETE rejects null and array JSON bodies without throwing", async () => {
  const text = await source("../app/api/marketing-drafts/route.ts");
  assert.match(text, /body = JSON\.parse\(bodyRead\.body\)[\s\S]*?if \(!body \|\| Array\.isArray\(body\) \|\| typeof body !== "object"\)/);
});

test("Shopify order sync enforces paid entitlement server-side before reading the store token", async () => {
  const text = await source("../app/api/shopify/sync/route.ts");
  const entitlement = text.indexOf("if (!paidPlanActive)");
  const tokenRead = text.indexOf("getShopifyAccessToken(installation.id)");
  const orderWrite = text.indexOf('rpc("upsert_shopify_order_with_quota"');
  assert.ok(entitlement > 0 && tokenRead > entitlement && orderWrite > tokenRead);
  assert.match(text, /code: "SHOPIFY_PAID_PLAN_REQUIRED"/);
  assert.match(text, /billing\?\.status === "active"/);
});

test("Public lead capture rejects null and array JSON bodies without throwing", async () => {
  const text = await source("../app/api/leads/route.ts");
  assert.match(text, /body = JSON\.parse\(rawBody\)[\s\S]*?if \(!body \|\| Array\.isArray\(body\) \|\| typeof body !== "object"\)/);
});

test("Shopify webhook rejects non-object JSON payloads after signature verification", async () => {
  const text = await source("../app/api/shopify/webhooks/route.ts");
  const verification = text.indexOf("verifyShopifyWebhook(rawBody, hmac, secret)");
  const parse = text.indexOf("payload = JSON.parse(rawBody)");
  const guard = text.indexOf("if (!payload || Array.isArray(payload) || typeof payload !== \"object\")");
  assert.ok(verification >= 0 && parse > verification && guard > parse);
});

test("English, German and Chinese UI dictionaries expose the same translation keys", async () => {
  const text = await source("../lib/i18n.ts");
  function keysFor(locale) {
    const start = text.indexOf(locale + ": {", text.indexOf("const dictionaries"));
    assert.ok(start >= 0, "missing " + locale + " dictionary");
    const open = text.indexOf("{", start);
    let depth = 0;
    let quote = null;
    let escaped = false;
    let end = -1;
    for (let i = open; i < text.length; i++) {
      const char = text[i];
      if (quote) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === quote) quote = null;
        continue;
      }
      if (char === '"' || char === "'" || char === "`") { quote = char; continue; }
      if (char === "{") depth++;
      else if (char === "}" && --depth === 0) { end = i; break; }
    }
    assert.ok(end > open, "unclosed " + locale + " dictionary");
    return [...text.slice(open + 1, end).matchAll(/(?:^|,|\n)\s*([A-Za-z][A-Za-z0-9_]*)\s*:/g)].map((match) => match[1]).sort();
  }
  const en = keysFor("en");
  assert.deepEqual(keysFor("de"), en);
  assert.deepEqual(keysFor("zh"), en);
  assert.ok(en.length >= 200, "unexpectedly small translation dictionary");
});

test("An active Shopify Free subscription cannot fall back to a paid workspace plan", async () => {
  const text = await source("../app/api/shopify/sync/route.ts");
  const billingStart = text.indexOf("let paidPlanActive = billing?.status === \"active\"");
  const fallbackStart = text.indexOf("if (!billing || billing.status !== \"active\")");
  const denial = text.indexOf("if (!paidPlanActive)");
  assert.ok(billingStart >= 0 && fallbackStart > billingStart && denial > fallbackStart);
  const primaryRule = text.slice(billingStart, fallbackStart);
  assert.match(primaryRule, /\["starter", "growth", "scale"\]/);
  assert.doesNotMatch(primaryRule, /free/);
});


test("Expired Shopify workspace sessions resume the signed OAuth callback without consuming the one-time code", async () => {
  const text = await source("../app/api/shopify/callback/route.ts");
  const sessionCheck = text.indexOf("sessionClient.auth.getUser()");
  const loginRedirect = text.indexOf("login.searchParams.set(\"next\", request.nextUrl.pathname + request.nextUrl.search)");
  const tokenExchange = text.indexOf("/admin/oauth/access_token");
  assert.ok(sessionCheck > 0 && loginRedirect > sessionCheck && tokenExchange > loginRedirect);
});


test("CSV export neutralizes formula markers even when preceded by whitespace or BOM", async () => {
  const text = await source("../app/api/leads/export/route.ts");
  assert.match(text, /const safe = \/\^\[\\\\s\\\\uFEFF\]\*\[=\+\\\\-@\]\/\.test\(text\)/);
  assert.match(text, /const safe = .*\? "'" \+ text : text/);
});
