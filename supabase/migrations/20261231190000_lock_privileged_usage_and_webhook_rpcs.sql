-- Keep privileged quota, throttling and webhook RPCs server-only.
-- These SECURITY DEFINER functions bypass ordinary table RLS and must never
-- be callable by browser-facing anon/authenticated roles.
revoke all on function public.claim_shopify_webhook_delivery(text, text, text)
  from public, anon, authenticated;
grant execute on function public.claim_shopify_webhook_delivery(text, text, text)
  to service_role;

revoke all on function public.consume_ai_insight_slot(uuid)
  from public, anon, authenticated;
grant execute on function public.consume_ai_insight_slot(uuid)
  to service_role;

revoke all on function public.consume_workspace_usage(uuid, text, bigint)
  from public, anon, authenticated;
grant execute on function public.consume_workspace_usage(uuid, text, bigint)
  to service_role;

revoke all on function public.refund_workspace_usage(uuid, text, date, bigint)
  from public, anon, authenticated;
grant execute on function public.refund_workspace_usage(uuid, text, date, bigint)
  to service_role;

revoke all on function public.consume_shopify_order_usage(uuid, text, bigint)
  from public, anon, authenticated;
grant execute on function public.consume_shopify_order_usage(uuid, text, bigint)
  to service_role;

revoke all on function public.upsert_shopify_order_with_quota(
  uuid, text, text, text, text, numeric, text, timestamptz, timestamptz
) from public, anon, authenticated;
grant execute on function public.upsert_shopify_order_with_quota(
  uuid, text, text, text, text, numeric, text, timestamptz, timestamptz
) to service_role;
