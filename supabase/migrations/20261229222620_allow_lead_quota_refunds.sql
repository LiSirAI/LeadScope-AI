create or replace function public.refund_workspace_usage(
  p_tenant_id uuid,
  p_metric_key text,
  p_period_start date,
  p_quantity bigint default 1
)
returns boolean
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_updated integer;
begin
  if p_quantity < 1 or p_quantity > 10000000 then
    raise exception 'Invalid refund quantity';
  end if;
  if p_metric_key not in ('ai_reports', 'leads') then
    raise exception 'Unsupported usage refund metric';
  end if;
  update public.workspace_usage_monthly
  set quantity = quantity - p_quantity, updated_at = now()
  where tenant_id = p_tenant_id
    and period_start = p_period_start
    and metric_key = p_metric_key
    and quantity >= p_quantity;
  get diagnostics v_updated = row_count;
  if v_updated = 0 then return false; end if;
  delete from public.workspace_usage_monthly
  where tenant_id = p_tenant_id
    and period_start = p_period_start
    and metric_key = p_metric_key
    and quantity = 0;
  return true;
end;
$function$;
