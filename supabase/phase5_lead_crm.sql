-- LeadScope AI Phase 5: lead capture, CRM notes and conversion recording.
-- Apply this complete migration once in Supabase SQL Editor.
-- It is safe to re-run: columns, tables, indexes and policies are guarded.

alter table public.leads
  add column if not exists full_name text,
  add column if not exists email text,
  add column if not exists phone text,
  add column if not exists message text,
  add column if not exists source text,
  add column if not exists estimated_value numeric(14,2),
  add column if not exists currency char(3),
  add column if not exists consent_at timestamptz;

alter table public.stores
  add column if not exists analytics_retention_days integer not null default 180;

do $
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'stores_analytics_retention_days_check'
      and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores
      add constraint stores_analytics_retention_days_check
      check (analytics_retention_days between 30 and 730);
  end if;
end
$;

create index if not exists idx_leads_tenant_created
  on public.leads(tenant_id, created_at desc);
create index if not exists idx_leads_store_email
  on public.leads(store_id, lower(email)) where email is not null;

create table if not exists public.lead_notes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  author_user_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists idx_lead_notes_lead_created
  on public.lead_notes(lead_id, created_at desc);
alter table public.lead_notes enable row level security;

drop policy if exists "members read lead notes" on public.lead_notes;
create policy "members read lead notes" on public.lead_notes
for select to authenticated
using (public.is_tenant_member(tenant_id));

drop policy if exists "members add lead notes" on public.lead_notes;
create policy "members add lead notes" on public.lead_notes
for insert to authenticated
with check (
  author_user_id = auth.uid()
  and exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = lead_notes.tenant_id
      and tm.user_id = auth.uid()
      and tm.role in ('owner', 'admin', 'sales')
  )
  and exists (
    select 1 from public.leads l
    where l.id = lead_id and l.tenant_id = lead_notes.tenant_id
  )
);

drop policy if exists "members update leads" on public.leads;
create policy "members update leads" on public.leads
for update to authenticated
using (exists (select 1 from public.tenant_members tm where tm.tenant_id = leads.tenant_id and tm.user_id = auth.uid() and tm.role in ('owner', 'admin', 'sales')))
with check (exists (select 1 from public.tenant_members tm where tm.tenant_id = leads.tenant_id and tm.user_id = auth.uid() and tm.role in ('owner', 'admin', 'sales')));

drop policy if exists "members add manual leads" on public.leads;
create policy "members add manual leads" on public.leads
for insert to authenticated
with check (
  exists (select 1 from public.tenant_members tm where tm.tenant_id = leads.tenant_id and tm.user_id = auth.uid() and tm.role in ('owner', 'admin', 'sales'))
  and exists (
    select 1 from public.stores s
    where s.id = store_id and s.tenant_id = leads.tenant_id
  )
);

grant select, insert, update on public.leads to authenticated;
grant select, insert on public.lead_notes to authenticated;

drop policy if exists "workspace admins erase lead notes" on public.lead_notes;
create policy "workspace admins erase lead notes" on public.lead_notes
for delete to authenticated
using (
  exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = lead_notes.tenant_id
      and tm.user_id = auth.uid()
      and tm.role in ('owner', 'admin')
  )
);
grant delete on public.lead_notes to authenticated;

-- Private rate-limit table: only the SECURITY DEFINER RPC can access it.
create table if not exists public.lead_capture_limits (
  id text primary key,
  window_started_at timestamptz not null,
  request_count integer not null default 0
);
alter table public.lead_capture_limits enable row level security;

-- A public lead form requires a separate explicit contact-consent choice.
-- Tracking consent is optional; visitor/session attribution is attached only
-- when the visitor already has a valid tracked session.
create or replace function public.capture_public_lead(
  p_public_key uuid,
  p_name text,
  p_email text,
  p_phone text,
  p_message text,
  p_visitor_id text,
  p_session_id uuid,
  p_origin text,
  p_consent boolean,
  p_request_fingerprint text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $
declare
  v_store public.stores%rowtype;
  v_origin_host text;
  v_visitor_id uuid;
  v_lead_id uuid;
  v_rate_key text;
  v_ip_rate_key text;
  v_now timestamptz := now();
begin
  if p_consent is distinct from true then
    raise exception 'Explicit contact consent is required';
  end if;

  if p_email is null
     or length(trim(p_email)) < 5
     or length(p_email) > 254
     or p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then
    raise exception 'A valid email address is required';
  end if;

  if length(coalesce(p_name, '')) > 160
     or length(coalesce(p_phone, '')) > 50
     or length(coalesce(p_message, '')) > 3000 then
    raise exception 'A submitted field is too long';
  end if;

  if p_visitor_id is not null and length(p_visitor_id) > 80 then
    raise exception 'Invalid visitor identifier';
  end if;
  if p_origin is null or position('://' in p_origin) = 0 then
    raise exception 'A valid website Origin is required';
  end if;
  if p_request_fingerprint is null or p_request_fingerprint !~ '^[a-f0-9]{64}
  from public.stores
  where public_key = p_public_key
    and platform = 'website'
  limit 1;

  if not found then
    raise exception 'Website source was not found';
  end if;

  v_origin_host := lower(
    regexp_replace(
      split_part(split_part(p_origin, '://', 2), '/', 1),
      ':[0-9]+$', ''
    )
  );
  v_store.domain := lower(
    split_part(
      regexp_replace(trim(coalesce(v_store.domain, '')), '^https?://', '', 'i'),
      '/', 1
    )
  );
  v_store.domain := regexp_replace(v_store.domain, ':[0-9]+$', '');
  v_origin_host := regexp_replace(v_origin_host, '^www[.]', '');
  v_store.domain := regexp_replace(v_store.domain, '^www[.]', '');

  if v_store.domain = '' or v_origin_host = '' or v_store.domain <> v_origin_host then
    raise exception 'Website Origin does not match the registered domain';
  end if;

  -- Maximum five submissions per email and website per minute.
  v_rate_key := encode(
    extensions.digest(v_store.id::text || ':email:' || lower(trim(p_email)), 'sha256'),
    'hex'
  );
  v_ip_rate_key := encode(
    extensions.digest(v_store.id::text || ':ip:' || p_request_fingerprint, 'sha256'),
    'hex'
  );

  insert into public.lead_capture_limits(id, window_started_at, request_count)
  values (v_rate_key, v_now, 1)
  on conflict (id) do update set
    request_count = case
      when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
        then 1
      else public.lead_capture_limits.request_count + 1
    end,
    window_started_at = case
      when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
        then v_now
      else public.lead_capture_limits.window_started_at
    end;

  insert into public.lead_capture_limits(id, window_started_at, request_count)
  values (v_ip_rate_key, v_now, 1)
  on conflict (id) do update set
    request_count = case
      when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
        then 1
      else public.lead_capture_limits.request_count + 1
    end,
    window_started_at = case
      when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
        then v_now
      else public.lead_capture_limits.window_started_at
    end;

  if (select request_count from public.lead_capture_limits where id = v_rate_key) > 5
     or (select request_count from public.lead_capture_limits where id = v_ip_rate_key) > 10 then
    raise exception 'Too many submissions. Please try again later' using errcode = '54000';
  end if;

  delete from public.lead_capture_limits
  where window_started_at < v_now - interval '2 days';

  if p_visitor_id is not null then
    select id into v_visitor_id
    from public.visitors
    where store_id = v_store.id and anonymous_id = p_visitor_id
    limit 1;
  end if;

  select id into v_lead_id
  from public.leads
  where store_id = v_store.id
    and lower(email) = lower(trim(p_email))
    and status <> 'deleted'
  order by created_at desc
  limit 1;

  if v_lead_id is null then
    insert into public.leads (
      tenant_id, store_id, visitor_id, session_id,
      full_name, email, phone, message, source, status,
      contact_data, consent_at
    )
    values (
      v_store.tenant_id,
      v_store.id,
      v_visitor_id,
      case
        when exists (
          select 1 from public.sessions s
          where s.id = p_session_id
            and s.store_id = v_store.id
            and (v_visitor_id is null or s.visitor_id = v_visitor_id)
        ) then p_session_id
        else null
      end,
      nullif(trim(p_name), ''),
      lower(trim(p_email)),
      nullif(trim(p_phone), ''),
      nullif(trim(p_message), ''),
      coalesce(
        (select s.source from public.sessions s
         where s.id = p_session_id and s.store_id = v_store.id),
        'website form'
      ),
      'new',
      jsonb_build_object(
        'name', nullif(trim(p_name), ''),
        'email', lower(trim(p_email)),
        'phone', nullif(trim(p_phone), '')
      ),
      v_now
    )
    returning id into v_lead_id;
  else
    update public.leads
    set full_name = coalesce(nullif(trim(p_name), ''), full_name),
        phone = coalesce(nullif(trim(p_phone), ''), phone),
        message = coalesce(nullif(trim(p_message), ''), message),
        visitor_id = coalesce(visitor_id, v_visitor_id),
        updated_at = v_now,
        consent_at = coalesce(consent_at, v_now)
    where id = v_lead_id;
  end if;

  return v_lead_id;
end;
$$;

revoke all on function public.capture_public_lead(
  uuid, text, text, text, text, text, uuid, text, boolean, text
) from public, anon, authenticated;
grant execute on function public.capture_public_lead(
  uuid, text, text, text, text, text, uuid, text, boolean, text
) to service_role;

-- Conversion records can only be created/edited within the member's workspace.
drop policy if exists "members add conversions" on public.conversions;
create policy "members add conversions" on public.conversions
for insert to authenticated
with check (
  exists (select 1 from public.tenant_members tm where tm.tenant_id = conversions.tenant_id and tm.user_id = auth.uid() and tm.role in ('owner', 'admin', 'sales'))
  and (
    lead_id is null
    or exists (
      select 1 from public.leads l
      where l.id = lead_id
        and l.tenant_id = conversions.tenant_id
        and l.store_id = conversions.store_id
    )
  )
);

drop policy if exists "members update conversions" on public.conversions;
create policy "members update conversions" on public.conversions
for update to authenticated
using (exists (select 1 from public.tenant_members tm where tm.tenant_id = conversions.tenant_id and tm.user_id = auth.uid() and tm.role in ('owner', 'admin', 'sales')))
with check (
  exists (select 1 from public.tenant_members tm where tm.tenant_id = conversions.tenant_id and tm.user_id = auth.uid() and tm.role in ('owner', 'admin', 'sales'))
  and (
    lead_id is null
    or exists (
      select 1 from public.leads l
      where l.id = lead_id
        and l.tenant_id = conversions.tenant_id
        and l.store_id = conversions.store_id
    )
  )
);

grant select, insert, update on public.conversions to authenticated;


-- Atomically update a CRM lead and its won-conversion record.
-- This avoids a lead being marked as won while its revenue write fails.
create or replace function public.update_lead_status_and_conversion(
  p_lead_id uuid,
  p_status text,
  p_estimated_value numeric,
  p_currency text
) returns void
language plpgsql
set search_path = pg_catalog
as $
declare
  v_lead public.leads%rowtype;
  v_conversion_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_status not in ('new', 'contacted', 'qualified', 'won', 'lost', 'deleted') then
    raise exception 'Invalid lead status';
  end if;

  if p_estimated_value is not null and (
    p_estimated_value < 0
    or p_estimated_value > 1000000000
    or coalesce(p_currency, '') !~ '^[A-Z]{3}$'
  ) then
    raise exception 'Invalid conversion amount or currency';
  end if;

  select * into v_lead
  from public.leads
  where id = p_lead_id
  for update;

  if not found then
    raise exception 'Lead not found';
  end if;

  if not exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = v_lead.tenant_id
      and tm.user_id = auth.uid()
      and tm.role in ('owner', 'admin', 'sales')
  ) then
    raise exception 'CRM write permission denied' using errcode = '42501';
  end if;

  update public.leads
  set status = p_status,
      updated_at = now(),
      estimated_value = coalesce(p_estimated_value, estimated_value),
      currency = case when p_estimated_value is not null then p_currency else currency end
  where id = p_lead_id;

  if p_status = 'won' and p_estimated_value is not null then
    select id into v_conversion_id
    from public.conversions
    where lead_id = p_lead_id
      and conversion_type = 'lead_won'
    order by converted_at desc
    limit 1
    for update;

    if v_conversion_id is null then
      insert into public.conversions (
        tenant_id, store_id, lead_id, conversion_type,
        value, currency, attribution_model, converted_at
      ) values (
        v_lead.tenant_id, v_lead.store_id, v_lead.id, 'lead_won',
        p_estimated_value, p_currency, 'last_non_direct', now()
      );
    else
      update public.conversions
      set value = p_estimated_value,
          currency = p_currency,
          converted_at = now()
      where id = v_conversion_id;
    end if;
  end if;
end;
$$;

revoke all on function public.update_lead_status_and_conversion(uuid, text, numeric, text) from public;
grant execute on function public.update_lead_status_and_conversion(uuid, text, numeric, text) to authenticated;
 then
    raise exception 'A valid request fingerprint is required';
  end if;

  select * into v_store
  from public.stores
  where public_key = p_public_key
    and platform = 'website'
  limit 1;

  if not found then
    raise exception 'Website source was not found';
  end if;

  v_origin_host := lower(
    regexp_replace(
      split_part(split_part(p_origin, '://', 2), '/', 1),
      ':[0-9]+$', ''
    )
  );
  v_store.domain := lower(
    split_part(
      regexp_replace(trim(coalesce(v_store.domain, '')), '^https?://', '', 'i'),
      '/', 1
    )
  );
  v_store.domain := regexp_replace(v_store.domain, ':[0-9]+$', '');
  v_origin_host := regexp_replace(v_origin_host, '^www[.]', '');
  v_store.domain := regexp_replace(v_store.domain, '^www[.]', '');

  if v_store.domain = '' or v_origin_host = '' or v_store.domain <> v_origin_host then
    raise exception 'Website Origin does not match the registered domain';
  end if;

  -- Maximum five submissions per email and website per minute.
  v_rate_key := encode(
    digest(v_store.id::text || ':' || lower(trim(p_email)), 'sha256'),
    'hex'
  );
  insert into public.lead_capture_limits(id, window_started_at, request_count)
  values (v_rate_key, v_now, 1)
  on conflict (id) do update set
    request_count = case
      when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
        then 1
      else public.lead_capture_limits.request_count + 1
    end,
    window_started_at = case
      when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
        then v_now
      else public.lead_capture_limits.window_started_at
    end;

  if (select request_count from public.lead_capture_limits where id = v_rate_key) > 5 then
    raise exception 'Too many submissions. Please try again later';
  end if;

  delete from public.lead_capture_limits
  where window_started_at < v_now - interval '2 days';

  if p_visitor_id is not null then
    select id into v_visitor_id
    from public.visitors
    where store_id = v_store.id and anonymous_id = p_visitor_id
    limit 1;
  end if;

  select id into v_lead_id
  from public.leads
  where store_id = v_store.id
    and lower(email) = lower(trim(p_email))
    and status <> 'deleted'
  order by created_at desc
  limit 1;

  if v_lead_id is null then
    insert into public.leads (
      tenant_id, store_id, visitor_id, session_id,
      full_name, email, phone, message, source, status,
      contact_data, consent_at
    )
    values (
      v_store.tenant_id,
      v_store.id,
      v_visitor_id,
      case
        when exists (
          select 1 from public.sessions s
          where s.id = p_session_id
            and s.store_id = v_store.id
            and (v_visitor_id is null or s.visitor_id = v_visitor_id)
        ) then p_session_id
        else null
      end,
      nullif(trim(p_name), ''),
      lower(trim(p_email)),
      nullif(trim(p_phone), ''),
      nullif(trim(p_message), ''),
      coalesce(
        (select s.source from public.sessions s
         where s.id = p_session_id and s.store_id = v_store.id),
        'website form'
      ),
      'new',
      jsonb_build_object(
        'name', nullif(trim(p_name), ''),
        'email', lower(trim(p_email)),
        'phone', nullif(trim(p_phone), '')
      ),
      v_now
    )
    returning id into v_lead_id;
  else
    update public.leads
    set full_name = coalesce(nullif(trim(p_name), ''), full_name),
        phone = coalesce(nullif(trim(p_phone), ''), phone),
        message = coalesce(nullif(trim(p_message), ''), message),
        visitor_id = coalesce(visitor_id, v_visitor_id),
        updated_at = v_now,
        consent_at = coalesce(consent_at, v_now)
    where id = v_lead_id;
  end if;

  return v_lead_id;
end;
$$;

revoke all on function public.capture_public_lead(
  uuid, text, text, text, text, text, uuid, text, boolean
) from public;
grant execute on function public.capture_public_lead(
  uuid, text, text, text, text, text, uuid, text, boolean
) to anon, authenticated;

-- Conversion records can only be created/edited within the member's workspace.
drop policy if exists "members add conversions" on public.conversions;
create policy "members add conversions" on public.conversions
for insert to authenticated
with check (
  exists (select 1 from public.tenant_members tm where tm.tenant_id = conversions.tenant_id and tm.user_id = auth.uid() and tm.role in ('owner', 'admin', 'sales'))
  and (
    lead_id is null
    or exists (
      select 1 from public.leads l
      where l.id = lead_id
        and l.tenant_id = conversions.tenant_id
        and l.store_id = conversions.store_id
    )
  )
);

drop policy if exists "members update conversions" on public.conversions;
create policy "members update conversions" on public.conversions
for update to authenticated
using (exists (select 1 from public.tenant_members tm where tm.tenant_id = conversions.tenant_id and tm.user_id = auth.uid() and tm.role in ('owner', 'admin', 'sales')))
with check (
  exists (select 1 from public.tenant_members tm where tm.tenant_id = conversions.tenant_id and tm.user_id = auth.uid() and tm.role in ('owner', 'admin', 'sales'))
  and (
    lead_id is null
    or exists (
      select 1 from public.leads l
      where l.id = lead_id
        and l.tenant_id = conversions.tenant_id
        and l.store_id = conversions.store_id
    )
  )
);

grant select, insert, update on public.conversions to authenticated;


-- Atomically update a CRM lead and its won-conversion record.
-- This avoids a lead being marked as won while its revenue write fails.
create or replace function public.update_lead_status_and_conversion(
  p_lead_id uuid,
  p_status text,
  p_estimated_value numeric,
  p_currency text
) returns void
language plpgsql
set search_path = public
as $$
declare
  v_lead public.leads%rowtype;
  v_conversion_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_status not in ('new', 'contacted', 'qualified', 'won', 'lost', 'deleted') then
    raise exception 'Invalid lead status';
  end if;

  if p_estimated_value is not null and (
    p_estimated_value < 0
    or p_estimated_value > 1000000000
    or coalesce(p_currency, '') !~ '^[A-Z]{3}$'
  ) then
    raise exception 'Invalid conversion amount or currency';
  end if;

  select * into v_lead
  from public.leads
  where id = p_lead_id
  for update;

  if not found then
    raise exception 'Lead not found';
  end if;

  if not exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = v_lead.tenant_id
      and tm.user_id = auth.uid()
      and tm.role in ('owner', 'admin', 'sales')
  ) then
    raise exception 'CRM write permission denied' using errcode = '42501';
  end if;

  update public.leads
  set status = p_status,
      updated_at = now(),
      estimated_value = coalesce(p_estimated_value, estimated_value),
      currency = case when p_estimated_value is not null then p_currency else currency end
  where id = p_lead_id;

  if p_status = 'won' and p_estimated_value is not null then
    select id into v_conversion_id
    from public.conversions
    where lead_id = p_lead_id
      and conversion_type = 'lead_won'
    order by converted_at desc
    limit 1
    for update;

    if v_conversion_id is null then
      insert into public.conversions (
        tenant_id, store_id, lead_id, conversion_type,
        value, currency, attribution_model, converted_at
      ) values (
        v_lead.tenant_id, v_lead.store_id, v_lead.id, 'lead_won',
        p_estimated_value, p_currency, 'last_non_direct', now()
      );
    else
      update public.conversions
      set value = p_estimated_value,
          currency = p_currency,
          converted_at = now()
      where id = v_conversion_id;
    end if;
  end if;
end;
$$;

revoke all on function public.update_lead_status_and_conversion(uuid, text, numeric, text) from public;
grant execute on function public.update_lead_status_and_conversion(uuid, text, numeric, text) to authenticated;


-- Permanently erase personal lead fields while retaining non-identifying financial totals.
create or replace function public.erase_lead_personal_data(p_lead_id uuid)
returns void
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_lead public.leads%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_lead
  from public.leads
  where id = p_lead_id
  for update;

  if not found then
    raise exception 'Lead not found';
  end if;

  if not exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = v_lead.tenant_id
      and tm.user_id = auth.uid()
      and tm.role in ('owner', 'admin')
  ) then
    raise exception 'Only workspace owners or admins may erase personal data'
      using errcode = '42501';
  end if;

  delete from public.lead_notes where lead_id = p_lead_id;
  update public.conversions set lead_id = null where lead_id = p_lead_id;

  update public.leads
  set full_name = null,
      email = null,
      phone = null,
      message = null,
      source = null,
      contact_data = '{}'::jsonb,
      visitor_id = null,
      session_id = null,
      estimated_value = null,
      currency = null,
      consent_at = null,
      status = 'deleted',
      updated_at = now()
  where id = p_lead_id;
end;
$$;

revoke all on function public.erase_lead_personal_data(uuid) from public;
grant execute on function public.erase_lead_personal_data(uuid) to authenticated;


-- Workspace owners can choose an analytics retention period (30-730 days).
create or replace function public.set_store_analytics_retention(
  p_store_id uuid,
  p_retention_days integer
) returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_retention_days is null or p_retention_days < 30 or p_retention_days > 730 then
    raise exception 'Retention must be between 30 and 730 days';
  end if;
  if not exists (
    select 1 from public.stores s
    join public.tenant_members tm on tm.tenant_id = s.tenant_id
    where s.id = p_store_id
      and tm.user_id = auth.uid()
      and tm.role in ('owner', 'admin')
  ) then
    raise exception 'Only workspace owners or admins may change retention'
      using errcode = '42501';
  end if;
  update public.stores
  set analytics_retention_days = p_retention_days
  where id = p_store_id;
end;
$$;

revoke all on function public.set_store_analytics_retention(uuid, integer) from public;
grant execute on function public.set_store_analytics_retention(uuid, integer) to authenticated;

-- Delete visitor-level analytics records after each store's configured retention period.
-- Schedule this function daily with Supabase Cron; it is not self-scheduling.
create or replace function public.purge_expired_analytics_data()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_events bigint := 0;
  v_sessions bigint := 0;
  v_visitors bigint := 0;
begin
  delete from public.events e
  using public.stores s
  where e.store_id = s.id
    and e.occurred_at < now() - make_interval(days => s.analytics_retention_days);
  get diagnostics v_events = row_count;

  delete from public.sessions ss
  using public.stores s
  where ss.store_id = s.id
    and ss.started_at < now() - make_interval(days => s.analytics_retention_days);
  get diagnostics v_sessions = row_count;

  delete from public.visitors v
  using public.stores s
  where v.store_id = s.id
    and v.last_seen_at < now() - make_interval(days => s.analytics_retention_days);
  get diagnostics v_visitors = row_count;

  delete from public.tracking_rate_limits
  where bucket_start < now() - interval '2 days';
  delete from public.lead_capture_limits
  where window_started_at < now() - interval '2 days';

  return jsonb_build_object(
    'events_deleted', v_events,
    'sessions_deleted', v_sessions,
    'visitors_deleted', v_visitors
  );
end;
$$;

revoke all on function public.purge_expired_analytics_data() from public, anon, authenticated;
grant execute on function public.purge_expired_analytics_data() to service_role;

-- Workspace owners/admins can erase an identified visitor and the associated event/session history.
create or replace function public.erase_visitor_data(
  p_store_id uuid,
  p_visitor_id uuid
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.stores s
    join public.tenant_members tm on tm.tenant_id = s.tenant_id
    where s.id = p_store_id
      and tm.user_id = auth.uid()
      and tm.role in ('owner', 'admin')
  ) then
    raise exception 'Only workspace owners or admins may erase visitor data'
      using errcode = '42501';
  end if;

  delete from public.visitors
  where id = p_visitor_id and store_id = p_store_id;
  return found;
end;
$$;

revoke all on function public.erase_visitor_data(uuid, uuid) from public;
grant execute on function public.erase_visitor_data(uuid, uuid) to authenticated;
