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
  assert.match(page, /disabled\s*>\{copy\.coming\}/);
  assert.match(page, /paid checkout is not active yet/i);
});
