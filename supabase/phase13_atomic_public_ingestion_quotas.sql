-- Make public tracking and lead usage accounting atomic with ingestion.
-- A failed origin/rate-limit/quota check rolls back both the data write and quota update.

create or replace function public.ingest_website_event_with_quota(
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
  p_consent_granted boolean default false,
  p_active_seconds integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_tenant_id uuid;
  v_session_exists boolean;
  v_result jsonb;
  v_allowed boolean;
begin
  select s.tenant_id,
         exists (
           select 1 from public.sessions x
           where x.id = p_session_id and x.store_id = s.id
         )
    into v_tenant_id, v_session_exists
  from public.stores s
  where s.public_key = p_public_key
    and s.platform = 'website';

  if not found then
    raise exception 'Unknown tracking source' using errcode = '42501';
  end if;

  v_result := public.ingest_website_event(
    p_public_key, p_anonymous_id, p_session_id, p_event_type,
    p_page_path, p_origin, p_client_ip, p_source, p_medium,
    p_campaign, p_consent_granted, p_active_seconds
  );

  if p_event_type <> 'heartbeat' then
    v_allowed := public.consume_workspace_usage(v_tenant_id, 'tracked_events', 1);
    if not coalesce(v_allowed, false) then
      raise exception 'Workspace event quota reached' using errcode = '54000';
    end if;
  end if;

  if not coalesce(v_session_exists, false) then
    v_allowed := public.consume_workspace_usage(v_tenant_id, 'tracked_sessions', 1);
    if not coalesce(v_allowed, false) then
      raise exception 'Workspace session quota reached' using errcode = '54000';
    end if;
  end if;

  return v_result;
end;
$$;

revoke all on function public.ingest_website_event_with_quota(uuid,text,uuid,text,text,text,text,text,text,text,boolean,integer)
  from public, anon, authenticated;
grant execute on function public.ingest_website_event_with_quota(uuid,text,uuid,text,text,text,text,text,text,text,boolean,integer)
  to service_role;

create or replace function public.capture_public_lead_with_quota(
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
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_tenant_id uuid;
  v_lead_id uuid;
  v_allowed boolean;
begin
  select tenant_id into v_tenant_id
  from public.stores
  where public_key = p_public_key
    and platform = 'website';

  if not found then
    raise exception 'Website source was not found' using errcode = '42501';
  end if;

  v_lead_id := public.capture_public_lead(
    p_public_key, p_name, p_email, p_phone, p_message,
    p_visitor_id, p_session_id, p_origin, p_consent, p_request_fingerprint
  );

  v_allowed := public.consume_workspace_usage(v_tenant_id, 'leads', 1);
  if not coalesce(v_allowed, false) then
    raise exception 'Workspace lead quota reached' using errcode = '54000';
  end if;

  return v_lead_id;
end;
$$;

revoke all on function public.capture_public_lead_with_quota(uuid,text,text,text,text,text,uuid,text,boolean,text)
  from public, anon, authenticated;
grant execute on function public.capture_public_lead_with_quota(uuid,text,text,text,text,text,uuid,text,boolean,text)
  to service_role;
