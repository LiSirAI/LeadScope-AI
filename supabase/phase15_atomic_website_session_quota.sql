-- Phase 15: prevent duplicate session quota charges from concurrent first events.
-- Re-running is safe. Apply this migration in Supabase SQL Editor after review.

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
  -- Serialize first-touch events for the same website session. Without this lock,
  -- parallel first requests can both observe a missing session and charge the
  -- tracked_sessions quota more than once.
  perform pg_advisory_xact_lock(
    hashtextextended(p_public_key::text || ':' || p_session_id::text, 0)
  );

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

