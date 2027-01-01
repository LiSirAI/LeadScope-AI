import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("conversion inserts always require the referenced store to belong to the same tenant", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20270101150000_enforce_conversion_store_tenant.sql", import.meta.url), "utf8");
  const insertPolicy = sql.slice(sql.indexOf('create policy "members add conversions"'), sql.indexOf('drop policy if exists "members update conversions"'));
  assert.match(insertPolicy, /s\.id = conversions\.store_id/);
  assert.match(insertPolicy, /s\.tenant_id = conversions\.tenant_id/);
  assert.match(insertPolicy, /lead_id is null[\s\S]*or exists/);
  assert.match(insertPolicy, /tm\.role = any \(array\['owner'::text, 'admin'::text, 'sales'::text\]\)/);
});

test("conversion updates cannot move a row to a store or lead in another tenant", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20270101150000_enforce_conversion_store_tenant.sql", import.meta.url), "utf8");
  const updatePolicy = sql.slice(sql.indexOf('create policy "members update conversions"'));
  assert.match(updatePolicy, /using \([\s\S]*tm\.tenant_id = conversions\.tenant_id/);
  assert.match(updatePolicy, /with check \([\s\S]*s\.id = conversions\.store_id[\s\S]*s\.tenant_id = conversions\.tenant_id/);
  assert.match(updatePolicy, /l\.tenant_id = conversions\.tenant_id[\s\S]*l\.store_id = conversions\.store_id/);
});
