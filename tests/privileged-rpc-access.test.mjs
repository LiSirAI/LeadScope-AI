import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("privileged quota and webhook SECURITY DEFINER RPCs are restricted to service_role", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261231190000_lock_privileged_usage_and_webhook_rpcs.sql", import.meta.url), "utf8");
  const functions = [
    "claim_shopify_webhook_delivery",
    "consume_ai_insight_slot",
    "consume_workspace_usage",
    "refund_workspace_usage",
    "consume_shopify_order_usage",
    "upsert_shopify_order_with_quota"
  ];

  for (const name of functions) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(migration, new RegExp(`revoke all on function public\\.${escaped}\\(`, "i"), `${name} must revoke browser-role execution`);
    assert.match(migration, new RegExp(`from public, anon, authenticated`, "i"));
    assert.match(migration, new RegExp(`grant execute on function public\\.${escaped}\\(`, "i"), `${name} must explicitly grant server execution`);
    assert.match(migration, new RegExp(`to service_role`, "i"));
  }
});
