create table if not exists public.shopify_billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_domain text not null unique,
  subscription_gid text unique,
  plan_key text not null check (plan_key in ('free','starter','growth','scale')),
  status text not null default 'pending' check (status in ('pending','active','declined','cancelled','expired')),
  confirmation_url text,
  test_mode boolean not null default true,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.shopify_billing_subscriptions enable row level security;
drop policy if exists "members read Shopify billing subscriptions" on public.shopify_billing_subscriptions;
create policy "members read Shopify billing subscriptions" on public.shopify_billing_subscriptions
for select to authenticated using (public.is_tenant_member(tenant_id));
grant select on public.shopify_billing_subscriptions to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.shopify_billing_subscriptions from public, anon, authenticated;

create or replace function public.consume_shopify_order_usage(p_tenant_id uuid,p_shop_domain text,p_quantity bigint default 1)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_plan text; v_limit bigint; v_period date:=date_trunc('month',now())::date; v_accepted boolean;
begin
  if p_quantity<1 or p_quantity>10000000 then raise exception 'Invalid usage quantity'; end if;
  select plan_key into v_plan from public.shopify_billing_subscriptions
    where tenant_id=p_tenant_id and shop_domain=p_shop_domain and status='active';
  if v_plan is null then
    select plan_key into v_plan from public.workspace_subscriptions
      where tenant_id=p_tenant_id and status in ('active','trialing');
  end if;
  v_plan:=coalesce(v_plan,'free');
  v_limit:=case v_plan when 'starter' then 1000 when 'growth' then 10000 when 'scale' then 100000 else 0 end;
  if v_limit<p_quantity then return false; end if;
  insert into public.workspace_usage_monthly(tenant_id,period_start,metric_key,quantity)
  values(p_tenant_id,v_period,'shopify_orders_synced',p_quantity)
  on conflict(tenant_id,period_start,metric_key) do update
    set quantity=public.workspace_usage_monthly.quantity+excluded.quantity,updated_at=now()
    where public.workspace_usage_monthly.quantity+excluded.quantity<=v_limit
  returning true into v_accepted;
  return coalesce(v_accepted,false);
end; $$;
revoke all on function public.consume_shopify_order_usage(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.consume_shopify_order_usage(uuid,text,bigint) to service_role;