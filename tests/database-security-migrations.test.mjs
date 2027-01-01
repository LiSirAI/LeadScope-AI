import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("client roles cannot create triggers or foreign-key references on protected workspace tables", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20270101124000_revoke_unused_client_table_privileges.sql", import.meta.url), "utf8");
  for (const table of ["shopify_orders", "workspace_invitations", "workspace_subscriptions", "workspace_usage_monthly"]) {
    assert.ok(migration.includes(`public.${table}`), `Missing protected table: ${table}`);
  }
  assert.match(migration, /REVOKE REFERENCES, TRIGGER ON TABLE[\s\S]*FROM anon, authenticated/);
  assert.match(migration, /has_table_privilege\(role_name, format\('public\.%I', table_name\), privilege_name\)/);
  assert.match(migration, /ARRAY\['anon', 'authenticated'\]/);
  assert.match(migration, /ARRAY\['REFERENCES', 'TRIGGER'\]/);
});

test("internal subscription trigger function is not executable by client roles", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20270101124000_revoke_unused_client_table_privileges.sql", import.meta.url), "utf8");
  assert.match(migration, /REVOKE EXECUTE ON FUNCTION public\.touch_workspace_subscription_updated_at\(\) FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /has_function_privilege\('anon', 'public\.touch_workspace_subscription_updated_at\(\)', 'EXECUTE'\)/);
  assert.match(migration, /has_function_privilege\('authenticated', 'public\.touch_workspace_subscription_updated_at\(\)', 'EXECUTE'\)/);
});
