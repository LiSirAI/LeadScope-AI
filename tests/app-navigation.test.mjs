import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("primary navigation exposes all core product areas including billing and data sources", async () => {
  const source = await readFile(new URL("../app/app-navigation.tsx", import.meta.url), "utf8");
  for (const path of ['"/"', '"/leads"', '"/growth"', '"/analytics"', '"/billing"', '"/sources"']) {
    assert.ok(source.includes(path), `Missing primary navigation route: ${path}`);
  }
  assert.match(source, /href: "\/billing", key: "billing"/);
  assert.match(source, /href: "\/sources", key: "sources"/);
});

test("campaign link copy has a mobile-browser fallback", async () => {
  const source = await readFile(new URL("../app/growth/campaign-builder.tsx", import.meta.url), "utf8");
  assert.match(source, /navigator\.clipboard\.writeText\(generatedUrl\)/);
  assert.match(source, /document\.execCommand\("copy"\)/);
  assert.match(source, /window\.prompt\("Copy campaign URL:", generatedUrl\)/);
  assert.match(source, /area\.style\.position = "fixed"/);
});

test("campaign links preserve UTM source, medium, campaign and optional attribution fields", async () => {
  const source = await readFile(new URL("../app/growth/campaign-builder.tsx", import.meta.url), "utf8");
  for (const parameter of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) {
    assert.ok(source.includes(parameter), `Missing campaign attribution parameter: ${parameter}`);
  }
  assert.match(source, /url\.protocol !== "https:" && url\.protocol !== "http:"/);
});

test("empty workspace pages keep the primary navigation available", async () => {
  const leads = await readFile(new URL("../app/leads/page.tsx", import.meta.url), "utf8");
  const team = await readFile(new URL("../app/team/page.tsx", import.meta.url), "utf8");
  assert.match(leads, /if \(!tenantIds\.length\) return <main className="dashboard"><AppNavigation[^>]*activePath="\/leads"/);
  assert.match(team, /if \(!tenantIds\.length\) return <main className="dashboard"><AppNavigation[^>]*activePath="\/team"/);
});

test("merchant sources dashboard does not expose developer installation snippets", async () => {
  const source = await readFile(new URL("../app/sources/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /SourceSetupTools|Show tracking script|Copy code|Show accept code|Show reject code|Customer enquiry form integration/);
  assert.match(source, /translate\(locale,"addWebsiteToRegister"\)/);
  assert.match(source, /translate\(locale,"trackingTechNotice"\)/);
});

test("Shopify and website source screens have complete English, German and Chinese copy", async () => {
  const dictionary = await readFile(new URL("../lib/i18n.ts", import.meta.url), "utf8");
  const sources = await readFile(new URL("../app/sources/page.tsx", import.meta.url), "utf8");
  const sync = await readFile(new URL("../app/sources/shopify-sync.tsx", import.meta.url), "utf8");
  const billing = await readFile(new URL("../app/sources/shopify-billing.tsx", import.meta.url), "utf8");
  const requiredKeys = ["sourcesIntro", "shopifyConnectIntro", "developerPreview", "shopifyOAuthDisabled", "connectedShopifyStores", "trackingTechNotice", "trackingPrerequisites"];
  for (const key of requiredKeys) {
    assert.equal((dictionary.match(new RegExp("\\b" + key + ':"', "g")) || []).length, 3, `Expected English, German and Chinese translation for ${key}`);
    assert.ok(sources.includes(`translate(locale,"${key}")`), `Source screen does not use ${key}`);
  }
  for (const locale of ['en:', 'de:', 'zh:']) {
    assert.ok(sync.includes(locale), `Missing Shopify sync locale ${locale}`);
    assert.ok(billing.includes(locale), `Missing Shopify billing locale ${locale}`);
  }
  assert.match(sources, /<ShopifySync[^>]*locale=\{locale\}/);
  assert.match(sources, /<ShopifyBillingActions[^>]*locale=\{locale\}/);
});

test("Growth Center does not display zero metrics or recommendations when analytics queries fail", async () => {
  const source = await readFile(new URL("../app/growth/page.tsx", import.meta.url), "utf8");
  const dictionary = await readFile(new URL("../lib/i18n.ts", import.meta.url), "utf8");
  assert.match(source, /if \(!dataError\) \{/);
  assert.match(source, /dataError \? "—" : sessions\.toLocaleString\(\)/);
  assert.match(source, /dataError \? "—" : leads\.toLocaleString\(\)/);
  assert.match(source, /dataError \? "—" : orders\.toLocaleString\(\)/);
  assert.match(source, /growthDataUnavailable/);
  assert.equal((dictionary.match(/growthDataUnavailable:"/g) || []).length, 3);
});

test("Dashboard introduction is localized in English, German and Chinese", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const dictionary = await readFile(new URL("../lib/i18n.ts", import.meta.url), "utf8");
  assert.match(page, /translate\(locale,"dashboardIntro"\)/);
  assert.equal((dictionary.match(/dashboardIntro:"/g) || []).length, 3);
});

test("login page localizes all primary authentication copy in English, German and Chinese", async () => {
  const page = await readFile(new URL("../app/login/page.tsx", import.meta.url), "utf8");
  const dictionary = await readFile(new URL("../lib/i18n.ts", import.meta.url), "utf8");
  for (const key of ["welcome", "loginIntro", "forgotPasswordLabel", "newHereLabel", "createAccount"]) {
    assert.ok(page.includes(`translate(locale,"${key}")`) || page.includes(`translate(locale, "${key}")`), `Login page does not use ${key}`);
    assert.equal((dictionary.match(new RegExp("\\b" + key + ':"', "g")) || []).length, 3, `Expected three translations for ${key}`);
  }
});

test("login redirect accepts only safe same-origin next paths", async () => {
  const actions = await readFile(new URL("../app/actions.ts", import.meta.url), "utf8");
  const login = await readFile(new URL("../app/login/page.tsx", import.meta.url), "utf8");
  assert.match(login, /<input type="hidden" name="next" value=\{next \|\| ""\}/);
  assert.ok(actions.includes('next.startsWith("/") && !next.startsWith("//") && !next.includes("\\\\")'));
  assert.match(actions, /redirect\(next\.startsWith/);
});

test("global route loading state is accessible and does not imply empty workspace data", async () => {
  const source = await readFile(new URL("../app/loading.tsx", import.meta.url), "utf8");
  assert.match(source, /aria-busy="true"/);
  assert.match(source, /role="status"/);
  assert.match(source, /aria-live="polite"/);
  assert.match(source, /Loading your workspace/);
  assert.match(source, /Please wait while your workspace data is prepared/);
});

test("global route error boundary offers a retry and safe support reference", async () => {
  const source = await readFile(new URL("../app/error.tsx", import.meta.url), "utf8");
  assert.match(source, /"use client"/);
  assert.match(source, /role="alert"/);
  assert.match(source, /onClick=\{\(\) => reset\(\)\}/);
  assert.match(source, /error\.digest/);
  assert.match(source, /Your workspace data has not been changed by this error/);
});


test("Leads page translation keys exist in English, German and Chinese dictionaries", async () => {
  const page = await readFile(new URL("../app/leads/page.tsx", import.meta.url), "utf8");
  const dictionary = await readFile(new URL("../lib/i18n.ts", import.meta.url), "utf8");
  const keys = [...new Set([...page.matchAll(/translate\\(locale,\\s*"([^"]+)"\\)/g)].map((match) => match[1]))];
  assert.ok(keys.length > 0, "Leads page should use translation keys");
  for (const key of keys) {
    const matches = dictionary.match(new RegExp("\\b" + key + "\\s*:", "g")) ?? [];
    assert.ok(matches.length >= 3, `Missing locale translation for ${key}: expected en/de/zh entries`);
  }
});
