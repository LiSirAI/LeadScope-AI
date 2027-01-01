-- Remove client privileges that are not needed by the application.
-- RLS controls rows; SQL grants independently control which operations a role may invoke.
-- These four tables are accessed through authenticated SELECT policies or server-side service_role only.
REVOKE REFERENCES, TRIGGER ON TABLE
  public.shopify_orders,
  public.workspace_invitations,
  public.workspace_subscriptions,
  public.workspace_usage_monthly
FROM anon, authenticated;

DO $$
DECLARE
  table_name text;
  role_name text;
  privilege_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'shopify_orders',
    'workspace_invitations',
    'workspace_subscriptions',
    'workspace_usage_monthly'
  ] LOOP
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      FOREACH privilege_name IN ARRAY ARRAY['REFERENCES', 'TRIGGER'] LOOP
        IF has_table_privilege(role_name, format('public.%I', table_name), privilege_name) THEN
          RAISE EXCEPTION 'Unexpected % privilege remains for role % on public.%', privilege_name, role_name, table_name;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
END $$;
