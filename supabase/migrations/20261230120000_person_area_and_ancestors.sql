-- 1) The area a person belongs to, shared by everyone of the same paternal line.
-- 2) The top-ancestors page reads the tree itself instead of only lines approved by hand.
--
-- The line is every father above, then all sons and daughters below, going on through the men only. The area is written
-- on all of them, so archiving a duplicate loses nothing, and read from the line, so a child added later has it at once.
--
-- Backup scope: columns of public.people, so the backup and restore carry them as is; older files restore with none.

begin;

alter table public.people
  add column area_name text check (area_name is null or char_length(area_name) between 2 and 60),
  add column area_set_at timestamptz,
  add column area_by_admin boolean;

-- Only the function below writes these, never the browser directly.
create function private.guard_person_area()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.area_name := null; new.area_set_at := null; new.area_by_admin := null;
    else
      new.area_name := old.area_name; new.area_set_at := old.area_set_at; new.area_by_admin := old.area_by_admin;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_person_area() from public, anon, authenticated;
create trigger people_area_guard before insert or update on public.people for each row execute function private.guard_person_area();

create function private.paternal_line(p_person_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with recursive father as materialized (
    select e.parent_id, e.child_id from public.canonical_parent_edges e join public.people f on f.id = e.parent_id and f.gender = 'male'
  ), up(id) as (
    select p_person_id
    union
    select f.parent_id from up join father f on f.child_id = up.id
  ), line(id) as (
    select up.id from up where not exists (select 1 from father f where f.child_id = up.id)
    union
    select f.child_id from line join father f on f.parent_id = line.id
  )
  select id from line union select id from up;
$$;
revoke all on function private.paternal_line(uuid) from public, anon, authenticated;

create function public.get_person_area_v1(p_person_id uuid)
returns table (area text, people_count integer, can_edit boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with line as materialized (select p.id, p.area_name, p.area_set_at, p.area_by_admin from private.paternal_line(p_person_id) l(id) join public.people p on p.id = l.id and p.status = 'approved' and p.archived_at is null),
  chosen as (select l.area_name, bool_or(l.area_by_admin) as area_by_admin from line l where l.area_name is not null group by l.area_name order by count(*) desc, max(l.area_set_at) desc limit 1),
  me as (select private.active_role(auth.uid()) as role)
  select (select c.area_name from chosen c), (select count(*)::integer from line),
    coalesce((select me.role in ('admin', 'super_admin') from me), false)
    or (coalesce((select me.role from me), '') <> ''
      and exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.linked_person_id = p_person_id)
      and not coalesce((select c.area_by_admin from chosen c), false))
  where exists (select 1 from line l where l.id = p_person_id);
$$;
revoke all on function public.get_person_area_v1(uuid) from public;
grant execute on function public.get_person_area_v1(uuid) to anon, authenticated;

create function public.set_person_area_v1(p_person_id uuid, p_area text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(private.active_role(auth.uid()), '');
  v_admin boolean := v_role in ('admin', 'super_admin');
  v_area text := nullif(regexp_replace(trim(coalesce(p_area, '')), '\s+', ' ', 'g'), '');
  v_line uuid[];
begin
  if auth.uid() is null or v_role = '' then raise exception 'Authentication required'; end if;
  if not exists (select 1 from public.people p where p.id = p_person_id and p.status = 'approved' and p.archived_at is null) then raise exception 'Person not found'; end if;
  if not v_admin and not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.linked_person_id = p_person_id) then raise exception 'Not allowed'; end if;
  if v_area is not null and char_length(v_area) not between 2 and 60 then raise exception 'Invalid area'; end if;
  perform pg_advisory_xact_lock(hashtext('people.area'));
  v_line := array(select l.id from private.paternal_line(p_person_id) l(id));
  -- What an administrator decided for the line is not changed by one of its members.
  if not v_admin and exists (select 1 from public.people p where p.id = any (v_line) and p.area_name is not null and p.area_by_admin) then raise exception 'SET_BY_ADMIN'; end if;
  update public.people p set area_name = v_area, area_set_at = case when v_area is not null then now() end, area_by_admin = case when v_area is not null then v_admin end
    where p.id = any (v_line) and (p.area_name is distinct from v_area or p.area_by_admin is distinct from (case when v_area is not null then v_admin end));
  return array_length(v_line, 1);
end;
$$;
revoke all on function public.set_person_area_v1(uuid, text) from public, anon;
grant execute on function public.set_person_area_v1(uuid, text) to authenticated;

-- Names already in use, offered while choosing so one place is not written in several ways.
create function public.list_areas_v1()
returns table (area text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.area_name from public.people p where p.area_name is not null and p.status = 'approved' and p.archived_at is null
  group by p.area_name order by count(*) desc, p.area_name limit 40;
$$;
revoke all on function public.list_areas_v1() from public;
grant execute on function public.list_areas_v1() to anon, authenticated;

-- Same columns as before. A top ancestor is a man with no recorded parent and at least three generations below him.
create or replace function public.get_public_top_ancestors()
returns table (root_person_id uuid, root_name text, root_gender text, photo_url text, lineage_id uuid, lineage_name text, descendant_count integer, max_depth integer, direct_children_count integer, spouses jsonb, branches jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with recursive edges as materialized (
    select e.parent_id, e.child_id from public.canonical_parent_edges e
  ), roots as (
    select p.id from public.people p
    where p.status = 'approved' and p.archived_at is null and p.gender = 'male'
      and not exists (select 1 from edges e where e.child_id = p.id)
      and exists (select 1 from edges e where e.parent_id = p.id)
  ), walk(root, person_id, depth, path) as (
    select r.id, r.id, 0, array[r.id] from roots r
    union all
    select w.root, e.child_id, w.depth + 1, w.path || e.child_id
    from walk w join edges e on e.parent_id = w.person_id
    where w.depth < 20 and not (e.child_id = any (w.path))
  ), stats as (
    select w.root, (count(distinct w.person_id) - 1)::integer as descendant_count, max(w.depth) as max_depth
    from walk w group by w.root having max(w.depth) >= 3
  )
  select p.id, p.full_name, p.gender, p.photo_url, l.id, coalesce(l.display_name, 'ذرية ' || p.full_name), s.descendant_count, s.max_depth,
    (select count(distinct e.child_id)::integer from edges e where e.parent_id = p.id),
    coalesce((
      select jsonb_agg(jsonb_build_object('person_id', o.id, 'full_name', o.full_name, 'gender', o.gender, 'photo_url', o.photo_url) order by o.full_name)
      from public.family_units fu
      join public.people o on o.id = case when fu.husband_person_id = p.id then fu.wife_person_id else fu.husband_person_id end
      where fu.status = 'approved' and p.id in (fu.husband_person_id, fu.wife_person_id) and o.status = 'approved' and o.archived_at is null
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('person_id', c.id, 'full_name', c.full_name, 'gender', c.gender, 'photo_url', c.photo_url) order by c.full_name)
      from edges e join public.people c on c.id = e.child_id
      where e.parent_id = p.id and c.status = 'approved' and c.archived_at is null
    ), '[]'::jsonb)
  from stats s
  join public.people p on p.id = s.root
  left join lateral (select x.id, x.display_name from public.lineages x where x.root_person_id = p.id and x.status = 'approved' order by x.created_at limit 1) l on true
  order by s.descendant_count desc, s.max_depth desc, p.full_name;
$$;

notify pgrst, 'reload schema';

commit;
