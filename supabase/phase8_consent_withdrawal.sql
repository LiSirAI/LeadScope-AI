-- LeadScope AI Phase 8: server-side deletion when a visitor withdraws tracking consent.
-- The request is tied to a valid session UUID and the registered website origin.
-- CRM contact records are preserved; their visitor/session links use ON DELETE SET NULL.

create or replace function public.withdraw_website_visitor_consent(
  p_public_key uuid,
  p_anonymous_id text,
  p_session_id uuid,
  p_origin text
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_store public.stores%rowtype;
  v_visitor_id uuid;
  v_host text;
  v_domain text;
begin
  if p_public_key is null
    or p_anonymous_id is null or length(p_anonymous_id)<16 or length(p_anonymous_id)>80
    or p_session_id is null or p_origin is null then
    raise exception 'Invalid consent withdrawal request' using errcode='22023';
  end if;

  select * into v_store from public.stores
  where public_key=p_public_key and platform='website' limit 1;
  if not found then return false; end if;

  v_host := lower(regexp_replace(split_part(split_part(p_origin,'://',2),'/',1),':[0-9]+$',''));
  v_domain := lower(split_part(regexp_replace(trim(coalesce(v_store.domain,'')),'^https?://','','i'),'/',1));
  v_host := regexp_replace(v_host,'^www[.]','');
  v_domain := regexp_replace(regexp_replace(v_domain,':[0-9]+$',''),'^www[.]','');
  if coalesce(v_host,'')='' or coalesce(v_domain,'')='' or v_host is distinct from v_domain then
    raise exception 'Website origin does not match the registered domain' using errcode='42501';
  end if;

  select v.id into v_visitor_id
  from public.visitors v
  join public.sessions s on s.visitor_id=v.id and s.store_id=v.store_id
  where v.store_id=v_store.id and v.anonymous_id=p_anonymous_id and s.id=p_session_id
  limit 1;

  if v_visitor_id is null then return false; end if;

  delete from public.visitors where id=v_visitor_id and store_id=v_store.id;
  return found;
end;
$$;

revoke all on function public.withdraw_website_visitor_consent(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.withdraw_website_visitor_consent(uuid,text,uuid,text) to service_role;
