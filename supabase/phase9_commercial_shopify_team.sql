-- LeadScope Phase 9: commercial, Shopify and team foundation.
-- Existing workspaces are unaffected; secrets are never exposed to authenticated clients.
create table if not exists public.workspace_subscriptions (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  plan_key text not null default 'free' check (plan_key in ('free','starter','growth','scale')),
  status text not null default 'trialing' check (status in ('trialing','active','past_due','canceled','incomplete','unpaid')),
  billing_provider text check (billing_provider in ('stripe')),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.workspace_usage_monthly (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  period_start date not null,
  metric_key text not null check (metric_key in ('tracked_sessions','tracked_events','leads','ai_reports','shopify_orders_synced')),
  quantity bigint not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, period_start, metric_key)
);
create table if not exists public.shopify_installations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_domain text not null unique check (shop_domain ~ '^[a-z0-9][a-z0-9-]*[.]myshopify[.]com$'),
  encrypted_access_token text not null,
  scopes text[] not null default '{}',
  api_version text not null default '2026-01',
  status text not null default 'active' check (status in ('active','uninstalled','reauthorization_required')),
  installed_at timestamptz not null default now(),
  uninstalled_at timestamptz,
  last_order_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_shopify_installations_tenant on public.shopify_installations(tenant_id);
create unique index if not exists idx_shopify_one_active_store_per_workspace on public.shopify_installations(tenant_id) where status = 'active';
create table if not exists public.shopify_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_domain text not null,
  shopify_order_gid text not null,
  order_name text,
  currency char(3) not null,
  total_amount numeric(14,2) not null default 0 check (total_amount >= 0),
  financial_status text,
  created_at_shopify timestamptz,
  updated_at_shopify timestamptz,
  synced_at timestamptz not null default now(),
  unique (shop_domain, shopify_order_gid)
);
create index if not exists idx_shopify_orders_tenant_created on public.shopify_orders(tenant_id, created_at_shopify desc);
create table if not exists public.shopify_webhook_events (
  id uuid primary key default gen_random_uuid(),
  shop_domain text not null,
  delivery_id text not null,
  topic text not null,
  processing_status text not null default 'received' check (processing_status in ('received','processed','ignored','failed')),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (shop_domain, delivery_id)
);
create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  email text not null,
  role text not null check (role in ('admin','analyst','sales')),
  invited_by uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, email)
);
create index if not exists idx_workspace_invitations_email_pending
  on public.workspace_invitations(lower(email), expires_at) where status = 'pending';
alter table public.workspace_invitations add column if not exists token_hash text unique;
create table if not exists public.stripe_webhook_events (
  event_id text primary key,
  event_type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);
alter table public.workspace_subscriptions enable row level security;
alter table public.workspace_usage_monthly enable row level security;
alter table public.shopify_installations enable row level security;
alter table public.shopify_orders enable row level security;
alter table public.shopify_webhook_events enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.stripe_webhook_events enable row level security;
drop policy if exists "members read workspace subscription" on public.workspace_subscriptions;
create policy "members read workspace subscription" on public.workspace_subscriptions for select to authenticated using (public.is_tenant_member(tenant_id));
drop policy if exists "members read workspace usage" on public.workspace_usage_monthly;
create policy "members read workspace usage" on public.workspace_usage_monthly for select to authenticated using (public.is_tenant_member(tenant_id));
drop policy if exists "members read shopify orders" on public.shopify_orders;
create policy "members read shopify orders" on public.shopify_orders for select to authenticated using (public.is_tenant_member(tenant_id));
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
create or replace function private.is_workspace_admin(check_tenant uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select auth.uid() is not null and exists (
    select 1 from public.tenant_members tm where tm.tenant_id = check_tenant
      and tm.user_id = auth.uid() and tm.role in ('owner','admin')
  );
$$;
revoke all on function private.is_workspace_admin(uuid) from public, anon;
grant execute on function private.is_workspace_admin(uuid) to authenticated;
drop policy if exists "workspace admins read all workspace members" on public.tenant_members;
create policy "workspace admins read all workspace members" on public.tenant_members
for select to authenticated using (private.is_workspace_admin(tenant_id));
drop policy if exists "workspace admins read invitations" on public.workspace_invitations;
create policy "workspace admins read invitations" on public.workspace_invitations for select to authenticated using (private.is_workspace_admin(tenant_id));
grant select on public.workspace_subscriptions, public.workspace_usage_monthly, public.shopify_orders, public.workspace_invitations to authenticated;
revoke all on public.shopify_installations, public.shopify_webhook_events, public.stripe_webhook_events from public, anon, authenticated;
drop policy if exists "workspace admins update non-owner members" on public.tenant_members;
create policy "workspace admins update non-owner members" on public.tenant_members for update to authenticated
using (role <> 'owner' and private.is_workspace_admin(tenant_id))
with check (role <> 'owner' and private.is_workspace_admin(tenant_id));
drop policy if exists "workspace admins remove non-owner members" on public.tenant_members;
create policy "workspace admins remove non-owner members" on public.tenant_members for delete to authenticated
using (role <> 'owner' and private.is_workspace_admin(tenant_id));
grant update, delete on public.tenant_members to authenticated;
create or replace function public.accept_workspace_invitations_for_new_user()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  insert into public.tenant_members(tenant_id,user_id,role)
  select wi.tenant_id,new.id,wi.role from public.workspace_invitations wi
  where lower(wi.email)=lower(new.email) and wi.status='pending' and wi.expires_at>now()
  on conflict (tenant_id,user_id) do nothing;
  update public.workspace_invitations set status='accepted',accepted_at=now()
  where lower(email)=lower(new.email) and status='pending' and expires_at>now();
  return new;
end; $$;
revoke all on function public.accept_workspace_invitations_for_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_accept_workspace_invitations on auth.users;
create trigger on_auth_user_accept_workspace_invitations after insert on auth.users
for each row execute function public.accept_workspace_invitations_for_new_user();
create or replace function public.touch_workspace_subscription_updated_at()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin new.updated_at:=now(); return new; end; $$;
drop trigger if exists workspace_subscriptions_touch_updated_at on public.workspace_subscriptions;
create trigger workspace_subscriptions_touch_updated_at before update on public.workspace_subscriptions
for each row execute function public.touch_workspace_subscription_updated_at();

-- Ensure every existing and future workspace has a free plan row.
create or replace function public.ensure_workspace_free_subscription()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  insert into public.workspace_subscriptions(tenant_id,plan_key,status)
  values (new.id,'free','active') on conflict (tenant_id) do nothing;
  return new;
end; $$;
revoke all on function public.ensure_workspace_free_subscription() from public, anon, authenticated;
drop trigger if exists tenants_create_free_subscription on public.tenants;
create trigger tenants_create_free_subscription after insert on public.tenants
for each row execute function public.ensure_workspace_free_subscription();
insert into public.workspace_subscriptions(tenant_id,plan_key,status)
select id,'free','active' from public.tenants on conflict (tenant_id) do nothing;

create or replace function public.consume_workspace_usage(p_tenant_id uuid,p_metric_key text,p_quantity bigint default 1)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_plan text; v_status text; v_limit bigint; v_period date := date_trunc('month',now())::date; v_accepted boolean;
begin
  if p_quantity < 1 or p_quantity > 10000000 then raise exception 'Invalid usage quantity'; end if;
  if p_metric_key not in ('tracked_sessions','tracked_events','leads','ai_reports','shopify_orders_synced') then raise exception 'Invalid usage metric'; end if;
  select plan_key,status into v_plan,v_status from public.workspace_subscriptions where tenant_id=p_tenant_id;
  v_plan:=coalesce(v_plan,'free');
  if coalesce(v_status,'active') not in ('active','trialing') then v_plan:='free'; end if;
  v_limit:=case v_plan
    when 'starter' then case p_metric_key when 'tracked_sessions' then 10000 when 'tracked_events' then 100000 when 'leads' then 1000 when 'ai_reports' then 100 when 'shopify_orders_synced' then 1000 else 0 end
    when 'growth' then case p_metric_key when 'tracked_sessions' then 100000 when 'tracked_events' then 1000000 when 'leads' then 10000 when 'ai_reports' then 500 when 'shopify_orders_synced' then 10000 else 0 end
    when 'scale' then case p_metric_key when 'tracked_sessions' then 1000000 when 'tracked_events' then 10000000 when 'leads' then 100000 when 'ai_reports' then 5000 when 'shopify_orders_synced' then 100000 else 0 end
    else case p_metric_key when 'tracked_sessions' then 1000 when 'tracked_events' then 10000 when 'leads' then 100 when 'ai_reports' then 10 when 'shopify_orders_synced' then 0 else 0 end
  end;
  if v_limit < p_quantity then return false; end if;
  insert into public.workspace_usage_monthly(tenant_id,period_start,metric_key,quantity)
  values (p_tenant_id,v_period,p_metric_key,p_quantity)
  on conflict (tenant_id,period_start,metric_key) do update
    set quantity=public.workspace_usage_monthly.quantity+excluded.quantity,updated_at=now()
    where public.workspace_usage_monthly.quantity+excluded.quantity<=v_limit
  returning true into v_accepted;
  return coalesce(v_accepted,false);
end; $$;
revoke all on function public.consume_workspace_usage(uuid,text,bigint) from public, anon, authenticated;
grant execute on function public.consume_workspace_usage(uuid,text,bigint) to service_role;
