-- LeadScope AI: restore read access for authenticated workspace members.
-- RLS remains enabled; these grants do NOT bypass tenant isolation policies.

grant usage on schema public to authenticated;

grant select on table
  public.tenant_members,
  public.tenants,
  public.stores
to authenticated;

-- Keep the existing row-level security policies in force.
alter table public.tenant_members enable row level security;
alter table public.tenants enable row level security;
alter table public.stores enable row level security;
