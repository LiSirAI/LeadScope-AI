import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("billing page presents the Free plan in all supported locales", async () => {
  const page = await readFile(new URL("../app/billing/page.tsx", import.meta.url), "utf8");
  for (const phrase of ["Free", "Kostenlos", "免费套餐", "€0 / month", "0 € / Monat", "€0 / 月"]) {
    assert.ok(page.includes(phrase), `Missing Free plan copy: ${phrase}`);
  }
  assert.match(page, /<article className="plan-card">[\s\S]*?copy\.freePrice[\s\S]*?copy\.freeDescription/);
  assert.match(page, /shopify_orders_synced: 0/);
  assert.match(page, /copy\.shopifyZero/);
});

test("paid plan cards are visible but cannot start checkout before billing is enabled", async () => {
  const page = await readFile(new URL("../app/billing/page.tsx", import.meta.url), "utf8");
  for (const plan of ['"starter","growth","scale"']) assert.ok(page.includes(plan));
  assert.match(page, /Object\.entries\(limits\[name\]\)\.map/);
  assert.match(page, /disabled\s*>\{copy\.coming\}/);
  assert.match(page, /paid checkout is not active yet/i);
});


test("billing page operational copy is localized in English, German and Chinese", async () => {
  const page = await readFile(new URL("../app/billing/page.tsx", import.meta.url), "utf8");
  for (const key of ["eyebrow", "intro", "noWorkspace", "createWorkspaceFirst", "backDashboard", "periodEnds", "cancellationScheduled", "ownerAdminOnly", "usageNote", "quotasFootnote", "trackedSessions", "trackedEvents"]) {
    assert.match(page, new RegExp(key + ":"));
  }
  assert.match(page, /copy\.eyebrow/);
  assert.match(page, /copy\.intro/);
  assert.match(page, /copy\.noWorkspace/);
  assert.match(page, /copy\.ownerAdminOnly/);
  assert.match(page, /toLocaleDateString\(locale === "zh" \? "zh-CN" : locale === "de" \? "de-DE" : "en-US"\)/);
});
