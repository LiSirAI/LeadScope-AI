-- LeadScope AI Phase 6: database security, RLS performance, and retention.
-- Idempotent: policies and cron job are replaced; indexes/extensions use IF NOT EXISTS.

-- Retire the old public lead-capture RPC overload; only the fingerprint-aware
-- server-side overload may be called by service_role.
revoke all on function public.capture_public_lead(uuid,text,text,text,text,text,uuid,text,boolean) from public, anon, authenticated;
revoke all on function public.capture_public_lead(uuid,text,text,text,text,text,uuid,text,boolean,text) from public, anon, authenticated;
grant execute on function public.capture_public_lead(uuid,text,text,text,text,text,uuid,text,boolean,text) to service_role;

-- Membership helper can safely run as invoker because tenant_members RLS exposes
-- only the current user's own membership rows.
alter function public.is_tenant_member(uuid) security invoker;
revoke all on function public.is_tenant_member(uuid) from public, anon;
grant execute on function public.is_tenant_member(uuid) to authenticated;

-- Website and campaign writes are protected by RLS, not SECURITY DEFINER.
grant select, insert on public.stores to authenticated;
drop policy if exists "workspace admins add website stores" on public.stores;
create policy "workspace admins add website stores" on public.stores
for insert to authenticated with check (
  platform='website' and exists (
    select 1 from public.tenant_members tm where tm.tenant_id=stores.tenant_id
    and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin')
  )
);

grant select, insert, update on public.tracking_sources, public.campaigns to authenticated;
drop policy if exists "workspace members add tracking sources" on public.tracking_sources;
create policy "workspace members add tracking sources" on public.tracking_sources
for insert to authenticated with check (
  exists(select 1 from public.tenant_members tm where tm.tenant_id=tracking_sources.tenant_id
    and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales'))
  and exists(select 1 from public.stores s where s.id=store_id and s.tenant_id=tracking_sources.tenant_id)
);
drop policy if exists "workspace members update tracking sources" on public.tracking_sources;
create policy "workspace members update tracking sources" on public.tracking_sources
for update to authenticated
using (exists(select 1 from public.tenant_members tm where tm.tenant_id=tracking_sources.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales')))
with check (exists(select 1 from public.tenant_members tm where tm.tenant_id=tracking_sources.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales')));

drop policy if exists "workspace members add campaigns" on public.campaigns;
create policy "workspace members add campaigns" on public.campaigns
for insert to authenticated with check (
  exists(select 1 from public.tenant_members tm where tm.tenant_id=campaigns.tenant_id
    and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales'))
  and exists(select 1 from public.stores s where s.id=store_id and s.tenant_id=campaigns.tenant_id)
);
drop policy if exists "workspace members update campaigns" on public.campaigns;
create policy "workspace members update campaigns" on public.campaigns
for update to authenticated
using (exists(select 1 from public.tenant_members tm where tm.tenant_id=campaigns.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales')))
with check (exists(select 1 from public.tenant_members tm where tm.tenant_id=campaigns.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales')));

alter function public.create_website_store(uuid,text,text) set search_path = pg_catalog;
alter function public.create_tracking_campaign(uuid,uuid,text,text,text,text) set search_path = pg_catalog;
alter function public.create_website_store(uuid,text,text) security invoker;
alter function public.create_tracking_campaign(uuid,uuid,text,text,text,text) security invoker;
revoke all on function public.create_website_store(uuid,text,text) from public, anon;
grant execute on function public.create_website_store(uuid,text,text) to authenticated;
revoke all on function public.create_tracking_campaign(uuid,uuid,text,text,text,text) from public, anon;
grant execute on function public.create_tracking_campaign(uuid,uuid,text,text,text,text) to authenticated;

-- Foreign-key indexes for joins and retention cleanup.
create index if not exists idx_audit_logs_actor_user_id on public.audit_logs(actor_user_id);
create index if not exists idx_audit_logs_tenant_id on public.audit_logs(tenant_id);
create index if not exists idx_campaigns_source_id on public.campaigns(source_id);
create index if not exists idx_conversions_lead_id on public.conversions(lead_id);
create index if not exists idx_conversions_store_id on public.conversions(store_id);
create index if not exists idx_events_session_id on public.events(session_id);
create index if not exists idx_events_store_id on public.events(store_id);
create index if not exists idx_lead_notes_author_user_id on public.lead_notes(author_user_id);
create index if not exists idx_lead_notes_tenant_id on public.lead_notes(tenant_id);
create index if not exists idx_leads_session_id on public.leads(session_id);
create index if not exists idx_leads_visitor_id on public.leads(visitor_id);
create index if not exists idx_sessions_store_id on public.sessions(store_id);
create index if not exists idx_sessions_visitor_id on public.sessions(visitor_id);
create index if not exists idx_tenant_members_user_id on public.tenant_members(user_id);
create index if not exists idx_tenants_created_by on public.tenants(created_by);
create index if not exists idx_tracking_rate_limits_store_id on public.tracking_rate_limits(store_id);
create index if not exists idx_tracking_sources_tenant_id on public.tracking_sources(tenant_id);

-- Cache auth.uid() once per statement in frequently used write policies.
drop policy if exists "members can read own memberships" on public.tenant_members;
create policy "members can read own memberships" on public.tenant_members
for select to authenticated using (user_id=(select auth.uid()));

drop policy if exists "members add lead notes" on public.lead_notes;
create policy "members add lead notes" on public.lead_notes
for insert to authenticated with check (
 author_user_id=(select auth.uid())
 and exists(select 1 from public.tenant_members tm where tm.tenant_id=lead_notes.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales'))
 and exists(select 1 from public.leads l where l.id=lead_id and l.tenant_id=lead_notes.tenant_id)
);
drop policy if exists "workspace admins erase lead notes" on public.lead_notes;
create policy "workspace admins erase lead notes" on public.lead_notes
for delete to authenticated using (
 exists(select 1 from public.tenant_members tm where tm.tenant_id=lead_notes.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin'))
);
drop policy if exists "members add manual leads" on public.leads;
create policy "members add manual leads" on public.leads
for insert to authenticated with check (
 exists(select 1 from public.tenant_members tm where tm.tenant_id=leads.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales'))
 and exists(select 1 from public.stores s where s.id=store_id and s.tenant_id=leads.tenant_id)
);
drop policy if exists "members update leads" on public.leads;
create policy "members update leads" on public.leads
for update to authenticated
using (exists(select 1 from public.tenant_members tm where tm.tenant_id=leads.tenant_id
 and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales')))
with check (exists(select 1 from public.tenant_members tm where tm.tenant_id=leads.tenant_id
 and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales')));

drop policy if exists "members add conversions" on public.conversions;
create policy "members add conversions" on public.conversions
for insert to authenticated with check (
 exists(select 1 from public.tenant_members tm where tm.tenant_id=conversions.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales'))
 and (lead_id is null or exists(select 1 from public.leads l where l.id=conversions.lead_id
  and l.tenant_id=conversions.tenant_id and l.store_id=conversions.store_id))
);
drop policy if exists "members update conversions" on public.conversions;
create policy "members update conversions" on public.conversions
for update to authenticated
using (exists(select 1 from public.tenant_members tm where tm.tenant_id=conversions.tenant_id
 and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales')))
with check (
 exists(select 1 from public.tenant_members tm where tm.tenant_id=conversions.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin','sales'))
 and (lead_id is null or exists(select 1 from public.leads l where l.id=conversions.lead_id
  and l.tenant_id=conversions.tenant_id and l.store_id=conversions.store_id))
);

-- Remove unnecessary table-level powers; RLS does not protect these privileges.
revoke truncate, references, trigger on all tables in schema public from public, anon, authenticated;
revoke all on table public.tracking_rate_limits, public.lead_capture_limits from public, anon, authenticated;

-- Store settings and visitor erasure use invoker rights with explicit owner/admin RLS.
grant update on public.stores to authenticated;
drop policy if exists "workspace admins update stores" on public.stores;
create policy "workspace admins update stores" on public.stores
for update to authenticated
using (exists(select 1 from public.tenant_members tm where tm.tenant_id=stores.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin')))
with check (exists(select 1 from public.tenant_members tm where tm.tenant_id=stores.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin')));

grant delete on public.visitors to authenticated;
drop policy if exists "workspace admins erase visitors" on public.visitors;
create policy "workspace admins erase visitors" on public.visitors
for delete to authenticated
using (exists(select 1 from public.tenant_members tm where tm.tenant_id=visitors.tenant_id
  and tm.user_id=(select auth.uid()) and tm.role in ('owner','admin')));

alter function public.set_website_tracking(uuid,boolean) security invoker;
alter function public.set_store_analytics_retention(uuid,integer) security invoker;
alter function public.erase_visitor_data(uuid,uuid) security invoker;
revoke all on function public.set_website_tracking(uuid,boolean) from public,anon;
grant execute on function public.set_website_tracking(uuid,boolean) to authenticated;
revoke all on function public.set_store_analytics_retention(uuid,integer) from public,anon;
grant execute on function public.set_store_analytics_retention(uuid,integer) to authenticated;
revoke all on function public.erase_visitor_data(uuid,uuid) from public,anon;
grant execute on function public.erase_visitor_data(uuid,uuid) to authenticated;

-- Workspace creation also uses invoker rights and narrowly scoped RLS.
grant insert on public.tenants, public.tenant_members to authenticated;
drop policy if exists "workspace creators can read their new workspace" on public.tenants;
drop policy if exists "members read tenants" on public.tenants;
drop policy if exists "members and creators read tenants" on public.tenants;
create policy "members and creators read tenants" on public.tenants
for select to authenticated
using (public.is_tenant_member(id) or created_by=(select auth.uid()));
drop policy if exists "users create own workspaces" on public.tenants;
create policy "users create own workspaces" on public.tenants
for insert to authenticated with check (created_by=(select auth.uid()));
drop policy if exists "workspace creators add initial owner membership" on public.tenant_members;
create policy "workspace creators add initial owner membership" on public.tenant_members
for insert to authenticated with check (
 user_id=(select auth.uid()) and role='owner'
 and exists(select 1 from public.tenants t where t.id=tenant_members.tenant_id
   and t.created_by=(select auth.uid()))
);
alter function public.create_workspace_for_current_user(text) security invoker;
revoke all on function public.create_workspace_for_current_user(text) from public,anon;
grant execute on function public.create_workspace_for_current_user(text) to authenticated;

-- Daily cleanup uses each store's configured retention period.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
do $$
declare v_job_id bigint;
begin
 for v_job_id in select jobid from cron.job where jobname='leadscope-analytics-retention'
 loop perform cron.unschedule(v_job_id); end loop;
end $$;
select cron.schedule('leadscope-analytics-retention','15 3 * * *',
 $$ select public.purge_expired_analytics_data(); $$);
