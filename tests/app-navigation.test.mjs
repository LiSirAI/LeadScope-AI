import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("primary navigation exposes all core product areas including data sources", async () => {
  const source = await readFile(new URL("../app/app-navigation.tsx", import.meta.url), "utf8");
  for (const path of ['"/"', '"/leads"', '"/growth"', '"/analytics"', '"/sources"']) {
    assert.ok(source.includes(path), `Missing primary navigation route: ${path}`);
  }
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
  assert.match(source, /no installation code is shown in this dashboard/i);
  assert.match(source, /tracking remains OFF until installation and consent handling have been completed/i);
});
