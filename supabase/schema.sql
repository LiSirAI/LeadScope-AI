-- LeadScope AI Phase 1 database foundation
-- Run in Supabase SQL Editor. This creates tenant-isolated core tables.
-- Do not store raw health, insurance application, payment-card or gambling data here.

create extension if not exists pgcrypto;

create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.tenant_members (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','admin','analyst','sales')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  platform text not null check (platform in ('website','shopify')),
  name text not null,
  domain text,
  created_at timestamptz not null default now(),
  unique (tenant_id, platform, domain)
);

create table if not exists public.tracking_sources (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  source_key text not null,
  medium text,
  created_at timestamptz not null default now(),
  unique (store_id, source_key)
);

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  source_id uuid references public.tracking_sources(id) on delete set null,
  name text not null,
  campaign_key text not null,
  created_at timestamptz not null default now(),
  unique (store_id, campaign_key)
);

create table if not exists public.visitors (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  anonymous_id text not null,
  first_source text,
  first_campaign text,
  consent_status text not null default 'unknown' check (consent_status in ('unknown','granted','denied','withdrawn')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (store_id, anonymous_id)
);

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  visitor_id uuid not null references public.visitors(id) on delete cascade,
  source text,
  medium text,
  campaign text,
  landing_page text,
  exit_page text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  active_duration_seconds integer not null default 0 check (active_duration_seconds >= 0)
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  event_type text not null check (event_type in ('page_view','click','form_submit','booking','checkout_started','purchase')),
  page_path text,
  occurred_at timestamptz not null default now(),
  properties jsonb not null default '{}'::jsonb
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  visitor_id uuid references public.visitors(id) on delete set null,
  session_id uuid references public.sessions(id) on delete set null,
  status text not null default 'new' check (status in ('new','contacted','qualified','won','lost','deleted')),
  contact_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  external_order_ref text,
  conversion_type text not null,
  value numeric(14,2),
  currency char(3),
  attribution_model text not null default 'last_non_direct',
  converted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  object_type text,
  object_id text,
  created_at timestamptz not null default now()
);

create index if not exists idx_stores_tenant on public.stores(tenant_id);
create index if not exists idx_visitors_tenant_store on public.visitors(tenant_id, store_id);
create index if not exists idx_sessions_tenant_started on public.sessions(tenant_id, started_at desc);
create index if not exists idx_events_tenant_time on public.events(tenant_id, occurred_at desc);
create index if not exists idx_leads_tenant_status on public.leads(tenant_id, status);
create index if not exists idx_conversions_tenant_date on public.conversions(tenant_id, converted_at desc);

-- Enable row-level security. No public/anonymous access is granted.
alter table public.tenants enable row level security;
alter table public.tenant_members enable row level security;
alter table public.stores enable row level security;
alter table public.tracking_sources enable row level security;
alter table public.campaigns enable row level security;
alter table public.visitors enable row level security;
alter table public.sessions enable row level security;
alter table public.events enable row level security;
alter table public.leads enable row level security;
alter table public.conversions enable row level security;
alter table public.audit_logs enable row level security;

-- A signed-in user can read their own tenant memberships.
create policy "members can read own memberships" on public.tenant_members
for select to authenticated using (user_id = auth.uid());

-- Tenant access helper: checks membership without exposing other tenants.
create or replace function public.is_tenant_member(check_tenant uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = check_tenant and tm.user_id = auth.uid()
  );
$$;

-- Read-only tenant policies for the initial dashboard foundation.
-- Writes will be added through authenticated server actions after auth is configured.
create policy "members read tenants" on public.tenants
for select to authenticated using (public.is_tenant_member(id));
create policy "members read stores" on public.stores
for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read sources" on public.tracking_sources
for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read campaigns" on public.campaigns
for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read visitors" on public.visitors
for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read sessions" on public.sessions
for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read events" on public.events
for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read leads" on public.leads
for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read conversions" on public.conversions
for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read audit logs" on public.audit_logs
for select to authenticated using (public.is_tenant_member(tenant_id));

-- IMPORTANT:
-- Do not expose service-role keys to the browser.
-- Do not enable anonymous tracking until consent checks, rate limits,
-- origin validation, retention and deletion workflows are implemented.
