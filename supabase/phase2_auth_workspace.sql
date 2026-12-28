-- LeadScope AI Phase 2: secure workspace creation
-- Run once in Supabase SQL Editor after Phase 1 schema.sql.
-- This function creates a tenant and makes the signed-in user its owner.
-- It does not expose a service-role key to the browser.

create or replace function public.create_workspace_for_current_user(workspace_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid;
  new_tenant_id uuid;
  cleaned_name text;
begin
  current_user_id := auth.uid();
  if current_user_id is null then
    raise exception 'You must be signed in to create a workspace';
  end if;

  cleaned_name := trim(workspace_name);
  if cleaned_name is null or length(cleaned_name) < 2 or length(cleaned_name) > 80 then
    raise exception 'Workspace name must be between 2 and 80 characters';
  end if;

  insert into public.tenants (name, created_by)
  values (cleaned_name, current_user_id)
  returning id into new_tenant_id;

  insert into public.tenant_members (tenant_id, user_id, role)
  values (new_tenant_id, current_user_id, 'owner');

  return new_tenant_id;
end;
$$;

revoke all on function public.create_workspace_for_current_user(text) from public;
grant execute on function public.create_workspace_for_current_user(text) to authenticated;

-- Authenticated users may read only their own membership rows.
drop policy if exists "members can read own memberships" on public.tenant_members;
create policy "members can read own memberships"
on public.tenant_members
for select to authenticated
using (user_id = auth.uid());

-- The existing tenant read policy uses is_tenant_member(id).
-- No direct client-side INSERT/UPDATE/DELETE policy is added here.
