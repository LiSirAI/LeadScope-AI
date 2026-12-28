-- LeadScope AI Phase 5: lead capture and CRM
-- Apply once in Supabase SQL Editor after the existing Phase 3 tracking migration.

alter table public.leads
  add column if not exists full_name text,
  add column if not exists email text,
  add column if not exists phone text,
  add column if not exists message text,
  add column if not exists source text,
  add column if not exists estimated_value numeric(14,2),
  add column if not exists currency char(3),
  add column if not exists consent_at timestamptz;

create index if not exists idx_leads_tenant_created on public.leads(tenant_id, created_at desc);
create index if not exists idx_leads_store_email on public.leads(store_id, lower(email)) where email is not null;

create table if not exists public.lead_notes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  author_user_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists idx_lead_notes_lead_created on public.lead_notes(lead_id, created_at desc);
alter table public.lead_notes enable row level security;

drop policy if exists "members read lead notes" on public.lead_notes;
create policy "members read lead notes" on public.lead_notes
for select to authenticated using (public.is_tenant_member(tenant_id));
drop policy if exists "members add lead notes" on public.lead_notes;
create policy "members add lead notes" on public.lead_notes
for insert to authenticated with check (
  public.is_tenant_member(tenant_id)
  and exists (select 1 from public.leads l where l.id = lead_id and l.tenant_id = lead_notes.tenant_id)
  and author_user_id = auth.uid()
);

drop policy if exists "members update leads" on public.leads;
create policy "members update leads" on public.leads
for update to authenticated using (public.is_tenant_member(tenant_id))
with check (public.is_tenant_member(tenant_id));
drop policy if exists "members add manual leads" on public.leads;
create policy "members add manual leads" on public.leads
for insert to authenticated with check (public.is_tenant_member(tenant_id));

grant select, insert, update on public.leads to authenticated;
grant select, insert on public.lead_notes to authenticated;

-- Public lead capture is intentionally consent-gated and limited to registered,
-- enabled websites whose request Origin matches the configured domain.
create table if not exists public.lead_capture_limits (
  id text primary key,
  window_started_at timestamptz not null,
  request_count integer not null default 0
);
alter table public.lead_capture_limits enable row level security;

create or replace function public.capture_public_lead(
  p_public_key uuid,
  p_name text,
  p_email text,
  p_phone text,
  p_message text,
  p_visitor_id text,
  p_session_id uuid,
  p_origin text,
  p_consent boolean
) returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_store public.stores%rowtype;
  v_origin_host text;
  v_visitor_id uuid;
  v_lead_id uuid;
  v_rate_key text;
  v_now timestamptz := now();
begin
  if p_consent is distinct from true then
    raise exception 'Explicit contact consent is required';
  end if;
  if p_email is null or length(trim(p_email)) < 5 or length(p_email) > 254
     or p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then
    raise exception 'A valid email address is required';
  end if;
  if length(coalesce(p_name,'')) > 160 or length(coalesce(p_phone,'')) > 50
     or length(coalesce(p_message,'')) > 3000 then
    raise exception 'A submitted field is too long';
  end if;
  if p_visitor_id is not null and length(p_visitor_id) > 80 then
    raise exception 'Invalid visitor identifier';
  end if;
  if p_origin is null then raise exception 'Origin is required'; end if;

  v_origin_host := lower(regexp_replace(split_part(split_part(p_origin, '://', 2), '/', 1), ':[0-9]+
  select * into v_store from public.stores
   where public_key = p_public_key and platform = 'website';
  v_store.domain := lower(split_part(regexp_replace(trim(coalesce(v_store.domain, '')), '^https?://', '', 'i'), '/', 1));
  v_store.domain := regexp_replace(v_store.domain, ':[0-9]+
    raise exception 'Website source is not enabled or Origin does not match';
  end if;

  v_rate_key := encode(digest(v_store.id::text || ':' || lower(trim(p_email)), 'sha256'), 'hex');
  insert into public.lead_capture_limits(id, window_started_at, request_count)
  values (v_rate_key, v_now, 1)
  on conflict (id) do update set
    request_count = case when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
      then 1 else public.lead_capture_limits.request_count + 1 end,
    window_started_at = case when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
      then v_now else public.lead_capture_limits.window_started_at end;
  if (select request_count from public.lead_capture_limits where id = v_rate_key) > 5 then
    raise exception 'Too many submissions. Please try again later';
  end if;

  if p_visitor_id is not null then
    select id into v_visitor_id from public.visitors
     where store_id = v_store.id and anonymous_id = p_visitor_id limit 1;
  end if;

  select id into v_lead_id from public.leads
   where store_id = v_store.id and lower(email) = lower(trim(p_email))
     and status <> 'deleted'
   order by created_at desc limit 1;

  if v_lead_id is null then
    insert into public.leads(tenant_id, store_id, visitor_id, session_id, full_name, email, phone, message, source, status, contact_data, consent_at)
    values (v_store.tenant_id, v_store.id, v_visitor_id,
      case when exists(select 1 from public.sessions s where s.id=p_session_id and s.store_id=v_store.id and (v_visitor_id is null or s.visitor_id=v_visitor_id)) then p_session_id else null end,
      nullif(trim(p_name),''), lower(trim(p_email)), nullif(trim(p_phone),''), nullif(trim(p_message),''),
      coalesce((select s.source from public.sessions s where s.id = p_session_id and s.store_id = v_store.id), 'website form'), 'new',
      jsonb_build_object('name', nullif(trim(p_name),''), 'email', lower(trim(p_email)), 'phone', nullif(trim(p_phone),'')),
      v_now)
    returning id into v_lead_id;
  else
    update public.leads set
      full_name = coalesce(nullif(trim(p_name),''), full_name),
      phone = coalesce(nullif(trim(p_phone),''), phone),
      message = coalesce(nullif(trim(p_message),''), message),
      visitor_id = coalesce(visitor_id, v_visitor_id),
      updated_at = v_now,
      consent_at = coalesce(consent_at, v_now)
    where id = v_lead_id;
  end if;
  return v_lead_id;
end;
$$;

revoke all on function public.capture_public_lead(uuid,text,text,text,text,text,uuid,text,boolean) from public;
grant execute on function public.capture_public_lead(uuid,text,text,text,text,text,uuid,text,boolean) to anon, authenticated;


-- Conversion records are writable only by members of the owning workspace.
drop policy if exists "members add conversions" on public.conversions;
create policy "members add conversions" on public.conversions
for insert to authenticated with check (
  public.is_tenant_member(tenant_id)
  and (lead_id is null or exists (
    select 1 from public.leads l
    where l.id = lead_id and l.tenant_id = conversions.tenant_id and l.store_id = conversions.store_id
  ))
);
drop policy if exists "members update conversions" on public.conversions;
create policy "members update conversions" on public.conversions
for update to authenticated using (public.is_tenant_member(tenant_id))
with check (public.is_tenant_member(tenant_id));
grant select, insert, update on public.conversions to authenticated;
, ''));
  v_origin_host := regexp_replace(v_origin_host, '^www[.]', '');
  select * into v_store from public.stores
   where public_key = p_public_key and platform = 'website';
  if not found or v_store.domain is null or lower(regexp_replace(v_store.domain, '^www[.]', '')) <> lower(regexp_replace(v_origin_host, '^www[.]', '')) then
    raise exception 'Website source is not enabled or Origin does not match';
  end if;

  v_rate_key := encode(digest(v_store.id::text || ':' || lower(trim(p_email)), 'sha256'), 'hex');
  insert into public.lead_capture_limits(id, window_started_at, request_count)
  values (v_rate_key, v_now, 1)
  on conflict (id) do update set
    request_count = case when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
      then 1 else public.lead_capture_limits.request_count + 1 end,
    window_started_at = case when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
      then v_now else public.lead_capture_limits.window_started_at end;
  if (select request_count from public.lead_capture_limits where id = v_rate_key) > 5 then
    raise exception 'Too many submissions. Please try again later';
  end if;

  if p_visitor_id is not null then
    select id into v_visitor_id from public.visitors
     where store_id = v_store.id and anonymous_id = p_visitor_id limit 1;
  end if;

  select id into v_lead_id from public.leads
   where store_id = v_store.id and lower(email) = lower(trim(p_email))
     and status <> 'deleted'
   order by created_at desc limit 1;

  if v_lead_id is null then
    insert into public.leads(tenant_id, store_id, visitor_id, session_id, full_name, email, phone, message, source, status, contact_data, consent_at)
    values (v_store.tenant_id, v_store.id, v_visitor_id,
      case when exists(select 1 from public.sessions s where s.id=p_session_id and s.store_id=v_store.id and (v_visitor_id is null or s.visitor_id=v_visitor_id)) then p_session_id else null end,
      nullif(trim(p_name),''), lower(trim(p_email)), nullif(trim(p_phone),''), nullif(trim(p_message),''),
      'website form', 'new',
      jsonb_build_object('name', nullif(trim(p_name),''), 'email', lower(trim(p_email)), 'phone', nullif(trim(p_phone),'')),
      v_now)
    returning id into v_lead_id;
  else
    update public.leads set
      full_name = coalesce(nullif(trim(p_name),''), full_name),
      phone = coalesce(nullif(trim(p_phone),''), phone),
      message = coalesce(nullif(trim(p_message),''), message),
      visitor_id = coalesce(visitor_id, v_visitor_id),
      updated_at = v_now
    where id = v_lead_id;
  end if;
  return v_lead_id;
end;
$$;

revoke all on function public.capture_public_lead(uuid,text,text,text,text,text,uuid,text,boolean) from public;
grant execute on function public.capture_public_lead(uuid,text,text,text,text,text,uuid,text,boolean) to anon, authenticated;


-- Conversion records are writable only by members of the owning workspace.
drop policy if exists "members add conversions" on public.conversions;
create policy "members add conversions" on public.conversions
for insert to authenticated with check (
  public.is_tenant_member(tenant_id)
  and (lead_id is null or exists (
    select 1 from public.leads l
    where l.id = lead_id and l.tenant_id = conversions.tenant_id and l.store_id = conversions.store_id
  ))
);
drop policy if exists "members update conversions" on public.conversions;
create policy "members update conversions" on public.conversions
for update to authenticated using (public.is_tenant_member(tenant_id))
with check (public.is_tenant_member(tenant_id));
grant select, insert, update on public.conversions to authenticated;
, '');
  v_store.domain := regexp_replace(v_store.domain, '^www[.]', '');
  if not found or v_store.domain = '' or v_store.domain <> v_origin_host then
    raise exception 'Website source is not enabled or Origin does not match';
  end if;

  v_rate_key := encode(digest(v_store.id::text || ':' || lower(trim(p_email)), 'sha256'), 'hex');
  insert into public.lead_capture_limits(id, window_started_at, request_count)
  values (v_rate_key, v_now, 1)
  on conflict (id) do update set
    request_count = case when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
      then 1 else public.lead_capture_limits.request_count + 1 end,
    window_started_at = case when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
      then v_now else public.lead_capture_limits.window_started_at end;
  if (select request_count from public.lead_capture_limits where id = v_rate_key) > 5 then
    raise exception 'Too many submissions. Please try again later';
  end if;

  if p_visitor_id is not null then
    select id into v_visitor_id from public.visitors
     where store_id = v_store.id and anonymous_id = p_visitor_id limit 1;
  end if;

  select id into v_lead_id from public.leads
   where store_id = v_store.id and lower(email) = lower(trim(p_email))
     and status <> 'deleted'
   order by created_at desc limit 1;

  if v_lead_id is null then
    insert into public.leads(tenant_id, store_id, visitor_id, session_id, full_name, email, phone, message, source, status, contact_data, consent_at)
    values (v_store.tenant_id, v_store.id, v_visitor_id,
      case when exists(select 1 from public.sessions s where s.id=p_session_id and s.store_id=v_store.id and (v_visitor_id is null or s.visitor_id=v_visitor_id)) then p_session_id else null end,
      nullif(trim(p_name),''), lower(trim(p_email)), nullif(trim(p_phone),''), nullif(trim(p_message),''),
      'website form', 'new',
      jsonb_build_object('name', nullif(trim(p_name),''), 'email', lower(trim(p_email)), 'phone', nullif(trim(p_phone),'')),
      v_now)
    returning id into v_lead_id;
  else
    update public.leads set
      full_name = coalesce(nullif(trim(p_name),''), full_name),
      phone = coalesce(nullif(trim(p_phone),''), phone),
      message = coalesce(nullif(trim(p_message),''), message),
      visitor_id = coalesce(visitor_id, v_visitor_id),
      updated_at = v_now
    where id = v_lead_id;
  end if;
  return v_lead_id;
end;
$$;

revoke all on function public.capture_public_lead(uuid,text,text,text,text,text,uuid,text,boolean) from public;
grant execute on function public.capture_public_lead(uuid,text,text,text,text,text,uuid,text,boolean) to anon, authenticated;


-- Conversion records are writable only by members of the owning workspace.
drop policy if exists "members add conversions" on public.conversions;
create policy "members add conversions" on public.conversions
for insert to authenticated with check (
  public.is_tenant_member(tenant_id)
  and (lead_id is null or exists (
    select 1 from public.leads l
    where l.id = lead_id and l.tenant_id = conversions.tenant_id and l.store_id = conversions.store_id
  ))
);
drop policy if exists "members update conversions" on public.conversions;
create policy "members update conversions" on public.conversions
for update to authenticated using (public.is_tenant_member(tenant_id))
with check (public.is_tenant_member(tenant_id));
grant select, insert, update on public.conversions to authenticated;
, ''));
  v_origin_host := regexp_replace(v_origin_host, '^www[.]', '');
  select * into v_store from public.stores
   where public_key = p_public_key and platform = 'website';
  if not found or v_store.domain is null or lower(regexp_replace(v_store.domain, '^www[.]', '')) <> lower(regexp_replace(v_origin_host, '^www[.]', '')) then
    raise exception 'Website source is not enabled or Origin does not match';
  end if;

  v_rate_key := encode(digest(v_store.id::text || ':' || lower(trim(p_email)), 'sha256'), 'hex');
  insert into public.lead_capture_limits(id, window_started_at, request_count)
  values (v_rate_key, v_now, 1)
  on conflict (id) do update set
    request_count = case when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
      then 1 else public.lead_capture_limits.request_count + 1 end,
    window_started_at = case when public.lead_capture_limits.window_started_at < v_now - interval '1 minute'
      then v_now else public.lead_capture_limits.window_started_at end;
  if (select request_count from public.lead_capture_limits where id = v_rate_key) > 5 then
    raise exception 'Too many submissions. Please try again later';
  end if;

  if p_visitor_id is not null then
    select id into v_visitor_id from public.visitors
     where store_id = v_store.id and anonymous_id = p_visitor_id limit 1;
  end if;

  select id into v_lead_id from public.leads
   where store_id = v_store.id and lower(email) = lower(trim(p_email))
     and status <> 'deleted'
   order by created_at desc limit 1;

  if v_lead_id is null then
    insert into public.leads(tenant_id, store_id, visitor_id, session_id, full_name, email, phone, message, source, status, contact_data, consent_at)
    values (v_store.tenant_id, v_store.id, v_visitor_id,
      case when exists(select 1 from public.sessions s where s.id=p_session_id and s.store_id=v_store.id and (v_visitor_id is null or s.visitor_id=v_visitor_id)) then p_session_id else null end,
      nullif(trim(p_name),''), lower(trim(p_email)), nullif(trim(p_phone),''), nullif(trim(p_message),''),
      'website form', 'new',
      jsonb_build_object('name', nullif(trim(p_name),''), 'email', lower(trim(p_email)), 'phone', nullif(trim(p_phone),'')),
      v_now)
    returning id into v_lead_id;
  else
    update public.leads set
      full_name = coalesce(nullif(trim(p_name),''), full_name),
      phone = coalesce(nullif(trim(p_phone),''), phone),
      message = coalesce(nullif(trim(p_message),''), message),
      visitor_id = coalesce(visitor_id, v_visitor_id),
      updated_at = v_now
    where id = v_lead_id;
  end if;
  return v_lead_id;
end;
$$;

revoke all on function public.capture_public_lead(uuid,text,text,text,text,text,uuid,text,boolean) from public;
grant execute on function public.capture_public_lead(uuid,text,text,text,text,text,uuid,text,boolean) to anon, authenticated;


-- Conversion records are writable only by members of the owning workspace.
drop policy if exists "members add conversions" on public.conversions;
create policy "members add conversions" on public.conversions
for insert to authenticated with check (
  public.is_tenant_member(tenant_id)
  and (lead_id is null or exists (
    select 1 from public.leads l
    where l.id = lead_id and l.tenant_id = conversions.tenant_id and l.store_id = conversions.store_id
  ))
);
drop policy if exists "members update conversions" on public.conversions;
create policy "members update conversions" on public.conversions
for update to authenticated using (public.is_tenant_member(tenant_id))
with check (public.is_tenant_member(tenant_id));
grant select, insert, update on public.conversions to authenticated;
