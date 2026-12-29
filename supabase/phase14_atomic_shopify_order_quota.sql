-- Make Shopify order upserts and monthly quota consumption atomic.
-- Serialize concurrent syncs of the same Shopify order to avoid double charging.

create or replace function public.upsert_shopify_order_with_quota(
  p_tenant_id uuid,
  p_shop_domain text,
  p_shopify_order_gid text,
  p_order_name text,
  p_currency text,
  p_total_amount numeric,
  p_financial_status text,
  p_created_at_shopify timestamptz,
  p_updated_at_shopify timestamptz
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_existing_tenant uuid;
  v_exists boolean;
  v_allowed boolean;
begin
  if p_tenant_id is null
     or p_shop_domain !~ '^[a-z0-9][a-z0-9-]*[.]myshopify[.]com$'
     or p_shopify_order_gid !~ '^gid://shopify/Order/[0-9]+$'
     or p_currency !~ '^[A-Z]{3}$'
     or p_total_amount is null
     or p_total_amount < 0
     or p_total_amount > 1000000000
     or length(coalesce(p_order_name,'')) > 100
     or length(coalesce(p_financial_status,'')) > 50 then
    raise exception 'Invalid Shopify order payload' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.shopify_installations i
    where i.tenant_id = p_tenant_id
      and i.shop_domain = p_shop_domain
      and i.status = 'active'
  ) then
    raise exception 'Active Shopify installation not found' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_shop_domain || ':' || p_shopify_order_gid, 0));

  select tenant_id into v_existing_tenant
  from public.shopify_orders
  where shop_domain = p_shop_domain
    and shopify_order_gid = p_shopify_order_gid;

  v_exists := found;
  if v_exists and v_existing_tenant <> p_tenant_id then
    raise exception 'Shopify order belongs to another workspace' using errcode = '42501';
  end if;

  if not v_exists then
    v_allowed := public.consume_shopify_order_usage(p_tenant_id, p_shop_domain, 1);
    if not coalesce(v_allowed, false) then
      raise exception 'Shopify order quota reached' using errcode = '54000';
    end if;
  end if;

  insert into public.shopify_orders(
    tenant_id, shop_domain, shopify_order_gid, order_name, currency,
    total_amount, financial_status, created_at_shopify, updated_at_shopify, synced_at
  )
  values(
    p_tenant_id, p_shop_domain, p_shopify_order_gid, p_order_name, p_currency,
    p_total_amount, p_financial_status, p_created_at_shopify, p_updated_at_shopify, now()
  )
  on conflict(shop_domain, shopify_order_gid) do update set
    order_name = excluded.order_name,
    currency = excluded.currency,
    total_amount = excluded.total_amount,
    financial_status = excluded.financial_status,
    created_at_shopify = excluded.created_at_shopify,
    updated_at_shopify = excluded.updated_at_shopify,
    synced_at = now();
end;
$$;

revoke all on function public.upsert_shopify_order_with_quota(uuid,text,text,text,text,numeric,text,timestamptz,timestamptz)
  from public, anon, authenticated;
grant execute on function public.upsert_shopify_order_with_quota(uuid,text,text,text,text,numeric,text,timestamptz,timestamptz)
  to service_role;
