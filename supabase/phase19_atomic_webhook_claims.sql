-- LeadScope Phase 19: serialize duplicate webhook deliveries with atomic database claims.
-- Claims expire after five minutes so providers can safely retry after a crashed worker.

alter table public.stripe_webhook_events
  add column if not exists processing_started_at timestamptz;

alter table public.shopify_webhook_events
  add column if not exists processing_started_at timestamptz;

alter table public.shopify_webhook_events
  drop constraint if exists shopify_webhook_events_processing_status_check;
alter table public.shopify_webhook_events
  add constraint shopify_webhook_events_processing_status_check
  check (processing_status in ('received','processing','processed','ignored','failed'));

create or replace function public.claim_stripe_webhook_event(p_event_id text, p_event_type text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_processed_at timestamptz;
  v_started_at timestamptz;
begin
  if p_event_id is null or length(p_event_id) < 3 or length(p_event_id) > 255
     or p_event_type is null or length(p_event_type) < 3 or length(p_event_type) > 255 then
    raise exception 'Invalid Stripe event identity';
  end if;

  insert into public.stripe_webhook_events(event_id, event_type)
  values (p_event_id, p_event_type)
  on conflict (event_id) do nothing;

  select processed_at, processing_started_at
    into v_processed_at, v_started_at
    from public.stripe_webhook_events
    where event_id = p_event_id
    for update;

  if v_processed_at is not null then
    return 'processed';
  end if;

  if v_started_at is not null and v_started_at > now() - interval '5 minutes' then
    return 'in_progress';
  end if;

  update public.stripe_webhook_events
    set event_type = p_event_type, processing_started_at = now()
    where event_id = p_event_id;

  return 'claimed';
end;
$$;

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
begin
  if p_shop_domain is null or p_shop_domain !~ '^[a-z0-9][a-z0-9-]*[.]myshopify[.]com$'
     or p_delivery_id is null or length(p_delivery_id) < 1 or length(p_delivery_id) > 255
     or p_topic is null or length(p_topic) < 1 or length(p_topic) > 100 then
    raise exception 'Invalid Shopify delivery identity';
  end if;

  insert into public.shopify_webhook_events(shop_domain, delivery_id, topic, processing_status)
  values (p_shop_domain, p_delivery_id, p_topic, 'received')
  on conflict (shop_domain, delivery_id) do nothing;

  select processing_status, processing_started_at
    into v_status, v_started_at
    from public.shopify_webhook_events
    where shop_domain = p_shop_domain and delivery_id = p_delivery_id
    for update;

  if not found then
    raise exception 'Shopify delivery receipt disappeared';
  end if;

  if v_status in ('processed','ignored') then
    return 'processed';
  end if;

  if v_status = 'processing' and v_started_at is not null
     and v_started_at > now() - interval '5 minutes' then
    return 'in_progress';
  end if;

  update public.shopify_webhook_events
    set topic = p_topic, processing_status = 'processing',
        processing_started_at = now(), processed_at = null
    where shop_domain = p_shop_domain and delivery_id = p_delivery_id;

  return 'claimed';
end;
$$;

revoke all on function public.claim_stripe_webhook_event(text,text) from public, anon, authenticated;
revoke all on function public.claim_shopify_webhook_delivery(text,text,text) from public, anon, authenticated;
grant execute on function public.claim_stripe_webhook_event(text,text) to service_role;
grant execute on function public.claim_shopify_webhook_delivery(text,text,text) to service_role;
