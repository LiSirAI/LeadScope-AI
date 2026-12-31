create table if not exists public.marketing_content_drafts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  draft_type text not null check (draft_type in ('product','landing','seo','traffic','social','email','ads')),
  product_name text not null,
  content text not null,
  brief jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists marketing_content_drafts_tenant_updated_idx
  on public.marketing_content_drafts (tenant_id, updated_at desc);

alter table public.marketing_content_drafts enable row level security;

drop policy if exists marketing_drafts_select_member on public.marketing_content_drafts;
create policy marketing_drafts_select_member on public.marketing_content_drafts
  for select to authenticated
  using (exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = marketing_content_drafts.tenant_id
      and tm.user_id = (select auth.uid())
  ));

drop policy if exists marketing_drafts_insert_member on public.marketing_content_drafts;
create policy marketing_drafts_insert_member on public.marketing_content_drafts
  for insert to authenticated
  with check (
    created_by = (select auth.uid()) and exists (
      select 1 from public.tenant_members tm
      where tm.tenant_id = marketing_content_drafts.tenant_id
        and tm.user_id = (select auth.uid())
    )
  );

drop policy if exists marketing_drafts_update_member on public.marketing_content_drafts;
create policy marketing_drafts_update_member on public.marketing_content_drafts
  for update to authenticated
  using (exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = marketing_content_drafts.tenant_id
      and tm.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = marketing_content_drafts.tenant_id
      and tm.user_id = (select auth.uid())
  ));

drop policy if exists marketing_drafts_delete_member on public.marketing_content_drafts;
create policy marketing_drafts_delete_member on public.marketing_content_drafts
  for delete to authenticated
  using (exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = marketing_content_drafts.tenant_id
      and tm.user_id = (select auth.uid())
  ));

grant select, insert, update, delete on public.marketing_content_drafts to authenticated;
revoke truncate, references, trigger on public.marketing_content_drafts from authenticated;
revoke all on public.marketing_content_drafts from anon;
