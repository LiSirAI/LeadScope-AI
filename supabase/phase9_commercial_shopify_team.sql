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
drop policy if exists "workspace admins read invitations" on public.workspace_invitations;
create policy "workspace admins read invitations" on public.workspace_invitations for select to authenticated using (public.is_workspace_admin(tenant_id));
grant select on public.workspace_subscriptions, public.workspace_usage_monthly, public.shopify_orders, public.workspace_invitations to authenticated;
revoke all on public.shopify_installations, public.shopify_webhook_events, public.stripe_webhook_events from public, anon, authenticated;
create or replace function public.is_workspace_admin(check_tenant uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select auth.uid() is not null and exists (
    select 1 from public.tenant_members tm where tm.tenant_id = check_tenant
      and tm.user_id = auth.uid() and tm.role in ('owner','admin')
  );
$$;
revoke all on function public.is_workspace_admin(uuid) from public, anon;
grant execute on function public.is_workspace_admin(uuid) to authenticated;
drop policy if exists "workspace admins update non-owner members" on public.tenant_members;
create policy "workspace admins update non-owner members" on public.tenant_members for update to authenticated
using (role <> 'owner' and public.is_workspace_admin(tenant_id))
with check (role <> 'owner' and public.is_workspace_admin(tenant_id));
drop policy if exists "workspace admins remove non-owner members" on public.tenant_members;
create policy "workspace admins remove non-owner members" on public.tenant_members for delete to authenticated
using (role <> 'owner' and public.is_workspace_admin(tenant_id));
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
