-- Every distinct way two people are related, the closest first, instead of a single road.
--
-- By blood: up from one, over at a shared ancestor (or a recorded brother or sister), down to the other.
-- By marriage: a relative of the first married to a relative of the second.
-- Closeness is the number of steps; a brother counts as the two steps he stands for, and a marriage adds three.
-- A road that only repeats a closer one through the same people is left out.
--
-- Backup scope: read-only function, no new data.

begin;

create function public.get_kinship_paths_v1(p_from uuid, p_to uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_inner uuid[];
  v_shared integer;
  v_other jsonb;
  v_result jsonb := '[]'::jsonb;
  v_ok boolean;
begin
  if p_from is null or p_to is null or p_from = p_to
    or (select count(*) from public.people p where p.id in (p_from, p_to) and p.status = 'approved' and p.archived_at is null) <> 2 then return v_result; end if;

  for v_row in
    with recursive person as materialized (
      select p.id, p.gender from public.people p where p.status = 'approved' and p.archived_at is null
    ), parent as materialized (
      select e.parent_id, e.child_id from public.canonical_parent_edges e join person a on a.id = e.parent_id join person b on b.id = e.child_id
    ), pair as materialized (
      select r.source_person_id as a, r.target_person_id as b, r.relation_type as kind from public.person_relationships r
        join person x on x.id = r.source_person_id join person y on y.id = r.target_person_id
        where r.status = 'approved' and r.relation_type in ('spouse', 'sibling')
      union
      select r.target_person_id, r.source_person_id, r.relation_type from public.person_relationships r
        join person x on x.id = r.source_person_id join person y on y.id = r.target_person_id
        where r.status = 'approved' and r.relation_type in ('spouse', 'sibling')
    ), brother as materialized (
      -- Only where the tree itself does not already show a shared parent.
      select s.a, s.b from pair s where s.kind = 'sibling'
        and not exists (select 1 from parent x join parent y on y.parent_id = x.parent_id where x.child_id = s.a and y.child_id = s.b)
    ), up(side, id, path) as (
      select s.side, s.id, array[s.id] from (values (1, p_from), (2, p_to)) s(side, id)
      union all
      select u.side, e.parent_id, u.path || e.parent_id from up u join parent e on e.child_id = u.id
      where cardinality(u.path) <= 7 and not (e.parent_id = any (u.path))
    ), blood as (
      select distinct on (a.path[1:cardinality(a.path) - 1], b.path[1:cardinality(b.path) - 1])
        a.path as head, b.path[1:cardinality(b.path) - 1] as tail, cardinality(a.path) + cardinality(b.path) - 2 as steps
      from up a join up b on b.side = 2 and b.id = a.id join person p on p.id = a.id
      where a.side = 1 and not (a.path[1:cardinality(a.path) - 1] && b.path[1:cardinality(b.path) - 1])
      order by a.path[1:cardinality(a.path) - 1], b.path[1:cardinality(b.path) - 1], case p.gender when 'male' then 0 else 1 end, a.id
    ), over as (
      select a.path as head, b.path as tail, cardinality(a.path) + cardinality(b.path) as steps
      from up a join brother s on s.a = a.id join up b on b.side = 2 and b.id = s.b
      where a.side = 1 and not (a.path && b.path)
    ), kin(side, id, path, steps) as (
      select u.side, u.id, u.path, cardinality(u.path) - 1 from up u where cardinality(u.path) <= 5
      union all
      select u.side, s.b, u.path || s.b, cardinality(u.path) + 1 from up u join brother s on s.a = u.id where cardinality(u.path) <= 4 and not (s.b = any (u.path))
      union all
      select k.side, e.child_id, k.path || e.child_id, k.steps + 1 from kin k join parent e on e.parent_id = k.id
      where k.steps < 5 and not (e.child_id = any (k.path))
        and not exists (select 1 from parent back where back.child_id = e.child_id and back.parent_id = any (k.path) and back.parent_id <> k.id)
    ), near as materialized (
      select distinct on (k.side, k.id) k.side, k.id, k.path, k.steps from kin k order by k.side, k.id, k.steps, k.path
    ), married as (
      select a.path as head, b.path as tail, a.steps + b.steps + 1 as steps
      from near a join pair s on s.kind = 'spouse' and s.a = a.id join near b on b.side = 2 and b.id = s.b
      where a.side = 1 and a.steps + b.steps <= 8 and not (a.path && b.path)
    ), every as (
      select head, tail, steps, 0 as marriages from blood union all select head, tail, steps, 0 from over union all select head, tail, steps, 1 from married
    )
    select e.head || array(select t.id from unnest(e.tail) with ordinality t(id, n) order by t.n desc) as path, e.marriages, e.steps,
      case when e.marriages = 1 and e.steps = 1 then 0 else e.steps + e.marriages * 3 end as score
    from every e order by score, e.marriages, path limit 150
  loop
    -- Far more roundabout than the closest one: true, but nobody would say it.
    exit when jsonb_array_length(v_result) > 0 and v_row.score > (v_result -> 0 ->> 'score')::integer + 6;
    v_inner := v_row.path[2:cardinality(v_row.path) - 1];
    v_ok := true;
    for v_other in select value from jsonb_array_elements(v_result) loop
      v_shared := (select count(*) from unnest(v_inner) i(id) where (v_other -> 'inner') ? i.id::text);
      -- Everyone on the closer road is on this one, or most of this one was already walked.
      if v_shared = jsonb_array_length(v_other -> 'inner') and v_shared > 0
        or v_shared * 2 > cardinality(v_inner) then v_ok := false; exit; end if;
    end loop;
    -- Going round through a husband or wife to reach someone who is a parent or child anyway.
    if v_ok and v_row.marriages > 0 and exists (select 1 from public.canonical_parent_edges e where e.parent_id = any (v_row.path) and e.child_id = any (v_row.path)
      and abs(array_position(v_row.path, e.parent_id) - array_position(v_row.path, e.child_id)) > 1) then v_ok := false; end if;
    if v_ok then
      v_result := v_result || jsonb_build_object('marriages', v_row.marriages, 'score', v_row.score, 'path', to_jsonb(v_row.path), 'inner', to_jsonb(v_inner));
      exit when jsonb_array_length(v_result) = 5;
    end if;
  end loop;

  return coalesce((
    select jsonb_agg(jsonb_build_object('marriages', r.value -> 'marriages', 'score', r.value -> 'score', 'steps', (
      select jsonb_agg(jsonb_build_object('step_no', s.n - 1, 'person_id', p.id, 'full_name', p.full_name, 'gender', p.gender, 'is_inferred', false,
        'relation_type', case
          when s.n = 1 then 'self'
          when exists (select 1 from public.canonical_parent_edges e where e.parent_id = p.id and e.child_id = s.before) then 'parent'
          when exists (select 1 from public.canonical_parent_edges e where e.child_id = p.id and e.parent_id = s.before) then 'child'
          when exists (select 1 from public.person_relationships x where x.status = 'approved' and x.relation_type = 'spouse' and ((x.source_person_id = p.id and x.target_person_id = s.before) or (x.target_person_id = p.id and x.source_person_id = s.before))) then 'spouse'
          else 'sibling' end) order by s.n)
      from (select t.id::uuid as id, t.n, lag(t.id) over (order by t.n)::uuid as before from jsonb_array_elements_text(r.value -> 'path') with ordinality t(id, n)) s
      join public.people p on p.id = s.id
    )) order by r.ordinality) from jsonb_array_elements(v_result) with ordinality r), '[]'::jsonb);
end;
$$;
revoke all on function public.get_kinship_paths_v1(uuid, uuid) from public;
grant execute on function public.get_kinship_paths_v1(uuid, uuid) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
