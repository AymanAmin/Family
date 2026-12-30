-- How many people opened a piece of news, each person once.
--
-- A signed-in person is one whatever phone they use; someone without an account is one per device. Opening it as a
-- visitor and signing in later on the same device stays one. Nobody, administrators included, can read who opened what.
--
-- Backup scope: a counter, like event_reactions, so it is left out. It has no foreign key to events because a restore
-- empties and refills that table, and the counts must survive it; the trigger clears them when news is really deleted.

begin;

create table public.event_views (
  event_id uuid not null,
  visitor_key uuid not null,
  user_id uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index event_views_person_idx on public.event_views (event_id, user_id) where user_id is not null;
create unique index event_views_visitor_idx on public.event_views (event_id, visitor_key) where user_id is null;
create index event_views_user_idx on public.event_views (user_id) where user_id is not null;
alter table public.event_views enable row level security;
revoke all on table public.event_views from public, anon, authenticated;

create function private.clear_event_views()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.event_views v where v.event_id = old.id;
  return null;
end;
$$;
revoke all on function private.clear_event_views() from public, anon, authenticated;
create trigger events_clear_views after delete on public.events for each row execute function private.clear_event_views();

create function public.view_event_v1(p_event_id uuid, p_visitor_key uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if p_visitor_key is null or not exists (select 1 from public.events e where e.id = p_event_id and e.status = 'approved') then raise exception 'Event not found'; end if;
  if v_user is not null then
    -- What this device counted before signing in was the same person.
    delete from public.event_views v where v.event_id = p_event_id and v.visitor_key = p_visitor_key and v.user_id is null;
    insert into public.event_views (event_id, visitor_key, user_id) values (p_event_id, p_visitor_key, v_user) on conflict do nothing;
  elsif not exists (select 1 from public.event_views v where v.event_id = p_event_id and v.visitor_key = p_visitor_key) then
    insert into public.event_views (event_id, visitor_key) values (p_event_id, p_visitor_key) on conflict do nothing;
  end if;
  return (select count(*) from public.event_views v where v.event_id = p_event_id);
end;
$$;
revoke all on function public.view_event_v1(uuid, uuid) from public;
grant execute on function public.view_event_v1(uuid, uuid) to anon, authenticated;

create function public.count_event_views_v1(p_event_ids uuid[])
returns table (event_id uuid, views bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select v.event_id, count(*) from public.event_views v where v.event_id = any (p_event_ids[1:60]) group by v.event_id;
$$;
revoke all on function public.count_event_views_v1(uuid[]) from public;
grant execute on function public.count_event_views_v1(uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
