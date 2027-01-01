-- Ensure every conversion is attached to a store in the same workspace,
-- including conversions that are not linked to an individual lead.
drop policy if exists "members add conversions" on public.conversions;
create policy "members add conversions"
on public.conversions
for insert
to authenticated
with check (
  exists (
    select 1
    from public.tenant_members tm
    where tm.tenant_id = conversions.tenant_id
      and tm.user_id = (select auth.uid())
      and tm.role = any (array['owner'::text, 'admin'::text, 'sales'::text])
  )
  and exists (
    select 1
    from public.stores s
    where s.id = conversions.store_id
      and s.tenant_id = conversions.tenant_id
  )
  and (
    lead_id is null
    or exists (
      select 1
      from public.leads l
      where l.id = conversions.lead_id
        and l.tenant_id = conversions.tenant_id
        and l.store_id = conversions.store_id
    )
  )
);

drop policy if exists "members update conversions" on public.conversions;
create policy "members update conversions"
on public.conversions
for update
to authenticated
using (
  exists (
    select 1
    from public.tenant_members tm
    where tm.tenant_id = conversions.tenant_id
      and tm.user_id = (select auth.uid())
      and tm.role = any (array['owner'::text, 'admin'::text, 'sales'::text])
  )
)
with check (
  exists (
    select 1
    from public.tenant_members tm
    where tm.tenant_id = conversions.tenant_id
      and tm.user_id = (select auth.uid())
      and tm.role = any (array['owner'::text, 'admin'::text, 'sales'::text])
  )
  and exists (
    select 1
    from public.stores s
    where s.id = conversions.store_id
      and s.tenant_id = conversions.tenant_id
  )
  and (
    lead_id is null
    or exists (
      select 1
      from public.leads l
      where l.id = conversions.lead_id
        and l.tenant_id = conversions.tenant_id
        and l.store_id = conversions.store_id
    )
  )
);
