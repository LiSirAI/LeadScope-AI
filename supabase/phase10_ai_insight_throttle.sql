create table if not exists public.ai_insight_request_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_request_at timestamptz not null default now()
);
alter table public.ai_insight_request_limits enable row level security;
revoke all on public.ai_insight_request_limits from public, anon, authenticated;

create or replace function public.consume_ai_insight_slot(p_user_id uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare accepted boolean;
begin
  if p_user_id is null then raise exception 'User ID required'; end if;
  insert into public.ai_insight_request_limits(user_id,last_request_at)
  values (p_user_id,now())
  on conflict (user_id) do update
    set last_request_at=excluded.last_request_at
    where public.ai_insight_request_limits.last_request_at < now() - interval '60 seconds'
  returning true into accepted;
  return coalesce(accepted,false);
end; $$;
revoke all on function public.consume_ai_insight_slot() from public, anon, authenticated;
revoke all on function public.consume_ai_insight_slot(uuid) from public, anon, authenticated;
grant execute on function public.consume_ai_insight_slot(uuid) to service_role;
drop function if exists public.consume_ai_insight_slot();