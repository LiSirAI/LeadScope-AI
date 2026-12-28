-- LeadScope AI Phase 3: privacy-gated website event collection.
-- Tracking remains disabled by default. Apply this complete file once.

create table if not exists public.tracking_rate_limits (
  bucket_start timestamptz not null,
  store_id uuid not null references public.stores(id) on delete cascade,
  client_fingerprint text not null,
  request_count integer not null default 0,
  primary key (bucket_start, store_id, client_fingerprint)
);

create index if not exists idx_tracking_rate_limits_bucket
  on public.tracking_rate_limits(bucket_start);

alter table public.tracking_rate_limits enable row level security;

create or replace function public.ingest_website_event(
  p_public_key uuid,
  p_anonymous_id text,
  p_session_id uuid,
  p_event_type text,
  p_page_path text,
  p_origin text,
  p_client_ip text,
  p_source text default null,
  p_medium text default null,
  p_campaign text default null,
  p_consent_granted boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $
declare
  v_store public.stores%rowtype;
  v_visitor_id uuid;
  v_bucket timestamptz := date_trunc('minute', now());
  v_fingerprint text;
  v_count integer;
  v_host text;
  v_domain text;
begin
  if p_public_key is null
     or p_anonymous_id is null
     or length(p_anonymous_id) < 16
     or length(p_anonymous_id) > 80
     or p_session_id is null
     or p_event_type not in ('page_view','click')
     or p_page_path is null
     or length(p_page_path) > 500
     or p_page_path !~ '^/'
     or p_origin is null
     or p_client_ip is null
     or p_client_ip !~ '^[a-f0-9]{64}     or p_consent_granted is not true then
    raise exception 'Invalid tracking request' using errcode = '22023';
  end if;

  select * into v_store
  from public.stores
  where public_key = p_public_key
    and platform = 'website'
  limit 1;

  if not found or v_store.tracking_enabled is not true then
    raise exception 'Tracking is not enabled for this website' using errcode = '42501';
  end if;

  v_host := lower(regexp_replace(split_part(split_part(p_origin, '://', 2), '/', 1), ':[0-9]+$', ''));
  v_domain := lower(split_part(regexp_replace(trim(v_store.domain), '^https?://', '', 'i'), '/', 1));
  v_domain := regexp_replace(v_domain, ':[0-9]+$', '');

  if v_host = '' or v_domain = '' or v_host <> v_domain then
    raise exception 'Website origin does not match the registered domain' using errcode = '42501';
  end if;

  if v_store.consent_required is true and p_consent_granted is not true then
    raise exception 'Visitor consent is required' using errcode = '42501';
  end if;

  v_fingerprint := encode(extensions.digest(p_client_ip, 'sha256'), 'hex');

  insert into public.tracking_rate_limits(bucket_start, store_id, client_fingerprint, request_count)
  values (v_bucket, v_store.id, v_fingerprint, 1)
  on conflict (bucket_start, store_id, client_fingerprint)
  do update set request_count = public.tracking_rate_limits.request_count + 1
  returning request_count into v_count;

  if v_count > 60 then
    raise exception 'Tracking rate limit exceeded' using errcode = '54000';
  end if;

  insert into public.visitors(tenant_id, store_id, anonymous_id, consent_status, last_seen_at)
  values (v_store.tenant_id, v_store.id, p_anonymous_id, 'granted', now())
  on conflict (store_id, anonymous_id)
  do update set consent_status = 'granted', last_seen_at = now()
  returning id into v_visitor_id;

  insert into public.sessions(id, tenant_id, store_id, visitor_id, source, medium, campaign, landing_page)
  values (
    p_session_id, v_store.tenant_id, v_store.id, v_visitor_id,
    left(nullif(p_source, ''), 120),
    left(nullif(p_medium, ''), 120),
    left(nullif(p_campaign, ''), 160),
    p_page_path
  )
  on conflict (id) do nothing;

  if not exists (
    select 1 from public.sessions
    where id = p_session_id and store_id = v_store.id and visitor_id = v_visitor_id
  ) then
    raise exception 'Invalid tracking session' using errcode = '22023';
  end if;

  insert into public.events(tenant_id, store_id, session_id, event_type, page_path, properties)
  values (v_store.tenant_id, v_store.id, p_session_id, p_event_type, p_page_path, '{}'::jsonb);

  delete from public.tracking_rate_limits
  where bucket_start < now() - interval '2 days';

  return jsonb_build_object('accepted', true);
end;
$$;

revoke all on function public.ingest_website_event(uuid,text,uuid,text,text,text,text,text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.ingest_website_event(uuid,text,uuid,text,text,text,text,text,text,text,boolean) to service_role;

create or replace function public.set_website_tracking(p_store_id uuid, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $
begin
  if not exists (
    select 1
    from public.stores s
    join public.tenant_members tm on tm.tenant_id = s.tenant_id
    where s.id = p_store_id
      and tm.user_id = auth.uid()
      and tm.role in ('owner','admin')
      and s.platform = 'website'
  ) then
    raise exception 'Only workspace owners or admins can change tracking settings'
      using errcode = '42501';
  end if;

  update public.stores
  set tracking_enabled = p_enabled,
      consent_required = true
  where id = p_store_id;
end;
$$;

revoke all on function public.set_website_tracking(uuid,boolean) from public;
grant execute on function public.set_website_tracking(uuid,boolean) to authenticated;

     or p_consent_granted is not true then
    raise exception 'Invalid tracking request' using errcode = '22023';
  end if;

  select * into v_store
  from public.stores
  where public_key = p_public_key
    and platform = 'website'
  limit 1;

  if not found or v_store.tracking_enabled is not true then
    raise exception 'Tracking is not enabled for this website' using errcode = '42501';
  end if;

  v_host := lower(regexp_replace(split_part(split_part(p_origin, '://', 2), '/', 1), ':[0-9]+$', ''));
  v_domain := lower(split_part(regexp_replace(trim(v_store.domain), '^https?://', '', 'i'), '/', 1));
  v_domain := regexp_replace(v_domain, ':[0-9]+$', '');

  if v_host = '' or v_domain = '' or v_host <> v_domain then
    raise exception 'Website origin does not match the registered domain' using errcode = '42501';
  end if;

  if v_store.consent_required is true and p_consent_granted is not true then
    raise exception 'Visitor consent is required' using errcode = '42501';
  end if;

  v_fingerprint := encode(extensions.digest(p_client_ip, 'sha256'), 'hex');

  insert into public.tracking_rate_limits(bucket_start, store_id, client_fingerprint, request_count)
  values (v_bucket, v_store.id, v_fingerprint, 1)
  on conflict (bucket_start, store_id, client_fingerprint)
  do update set request_count = public.tracking_rate_limits.request_count + 1
  returning request_count into v_count;

  if v_count > 60 then
    raise exception 'Tracking rate limit exceeded' using errcode = '54000';
  end if;

  insert into public.visitors(tenant_id, store_id, anonymous_id, consent_status, last_seen_at)
  values (v_store.tenant_id, v_store.id, p_anonymous_id, 'granted', now())
  on conflict (store_id, anonymous_id)
  do update set consent_status = 'granted', last_seen_at = now()
  returning id into v_visitor_id;

  insert into public.sessions(id, tenant_id, store_id, visitor_id, source, medium, campaign, landing_page)
  values (
    p_session_id, v_store.tenant_id, v_store.id, v_visitor_id,
    left(nullif(p_source, ''), 120),
    left(nullif(p_medium, ''), 120),
    left(nullif(p_campaign, ''), 160),
    p_page_path
  )
  on conflict (id) do nothing;

  if not exists (
    select 1 from public.sessions
    where id = p_session_id and store_id = v_store.id and visitor_id = v_visitor_id
  ) then
    raise exception 'Invalid tracking session' using errcode = '22023';
  end if;

  insert into public.events(tenant_id, store_id, session_id, event_type, page_path, properties)
  values (v_store.tenant_id, v_store.id, p_session_id, p_event_type, p_page_path, '{}'::jsonb);

  delete from public.tracking_rate_limits
  where bucket_start < now() - interval '2 days';

  return jsonb_build_object('accepted', true);
end;
$$;

revoke all on function public.ingest_website_event(uuid,text,uuid,text,text,text,text,text,text,text,boolean) from public;
grant execute on function public.ingest_website_event(uuid,text,uuid,text,text,text,text,text,text,text,boolean) to anon, authenticated;

create or replace function public.set_website_tracking(p_store_id uuid, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $
begin
  if not exists (
    select 1
    from public.stores s
    join public.tenant_members tm on tm.tenant_id = s.tenant_id
    where s.id = p_store_id
      and tm.user_id = auth.uid()
      and tm.role in ('owner','admin')
      and s.platform = 'website'
  ) then
    raise exception 'Only workspace owners or admins can change tracking settings'
      using errcode = '42501';
  end if;

  update public.stores
  set tracking_enabled = p_enabled,
      consent_required = true
  where id = p_store_id;
end;
$$;

revoke all on function public.set_website_tracking(uuid,boolean) from public;
grant execute on function public.set_website_tracking(uuid,boolean) to authenticated;
