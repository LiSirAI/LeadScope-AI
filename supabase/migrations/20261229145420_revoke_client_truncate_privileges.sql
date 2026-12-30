-- Client roles must never be able to TRUNCATE tenant or commerce data.
-- TRUNCATE bypasses row-level security, so only trusted server roles retain it.
REVOKE TRUNCATE ON TABLE
  public.shopify_orders,
  public.workspace_invitations,
  public.workspace_subscriptions,
  public.workspace_usage_monthly
FROM anon, authenticated;
