-- Allow quota-blocked Shopify order deliveries to be reclaimed after a paid-plan upgrade.
-- Other ignored deliveries (for example unsupported topics) remain terminal.

-- Before processing_error_code was introduced, supported order topics could only
-- be marked ignored by the zero-quota path. Backfill those legacy receipts so
-- existing orders can also be replayed after billing is enabled.
update public.shopify_webhook_events
set processing_error_code = 'quota_limit_reached'
where processing_status = 'ignored'
  and processing_error_code is null
  and topic in ('orders/create', 'orders/updated');

create or replace function public.claim_shopify_webhook_delivery(
  p_shop_domain text,
  p_delivery_id text,
  p_topic text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_status text;
  v_started_at timestamptz;
  v_error_code text;
begin
  if p_shop_domain is null or p_shop_domain !~ '^[a-z0-9][a-z0-9-]*[.]myshopify[.]com$'
     or p_delivery_id is null or length(p_delivery_id) < 1 or length(p_delivery_id) > 255
     or p_topic is null or length(p_topic) < 1 or length(p_topic) > 100 then
    raise exception 'Invalid Shopify delivery identity';
  end if;

  insert into public.shopify_webhook_events(shop_domain, delivery_id, topic, processing_status)
  values (p_shop_domain, p_delivery_id, p_topic, 'received')
  on conflict (shop_domain, delivery_id) do nothing;

  select processing_status, processing_started_at, processing_error_code
    into v_status, v_started_at, v_error_code
    from public.shopify_webhook_events
    where shop_domain = p_shop_domain and delivery_id = p_delivery_id
    for update;

  if not found then
    raise exception 'Shopify delivery receipt disappeared';
  end if;

  -- Quota-blocked orders are deliberately acknowledged and marked ignored so
  -- Shopify does not retry indefinitely. Once the shop upgrades, an explicit
  -- replay of that delivery must be allowed to pass through the quota check again.
  if v_status = 'processed'
     or (v_status = 'ignored' and v_error_code is distinct from 'quota_limit_reached') then
    return 'processed';
  end if;

  if v_status = 'processing' and v_started_at is not null
     and v_started_at > now() - interval '5 minutes' then
    return 'in_progress';
  end if;

  update public.shopify_webhook_events
    set topic = p_topic, processing_status = 'processing',
        processing_started_at = now(), processed_at = null,
        processing_error_code = null
    where shop_domain = p_shop_domain and delivery_id = p_delivery_id;

  return 'claimed';
end;
$$;

revoke all on function public.claim_shopify_webhook_delivery(text,text,text) from public, anon, authenticated;
grant execute on function public.claim_shopify_webhook_delivery(text,text,text) to service_role;
