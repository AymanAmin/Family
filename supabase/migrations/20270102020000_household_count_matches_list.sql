-- The number of families on the home screen counted couples whose husband or wife had since been deleted (archived),
-- while the list of families leaves them out. Both now follow the list. Reads only; no table or row changes.
create or replace function public.get_household_stats_v1()
returns table(household_count bigint, marriage_unit_count bigint, children_linked_count bigint)
language sql
stable
set search_path to ''
as $$
  select
    count(distinct fu.husband_person_id)::bigint as household_count,
    count(distinct fu.id)::bigint as marriage_unit_count,
    count(distinct fum.person_id) filter (where fum.member_role = 'child')::bigint as children_linked_count
  from public.family_units fu
  join public.people h on h.id = fu.husband_person_id and h.status = 'approved' and h.archived_at is null
  join public.people w on w.id = fu.wife_person_id and w.status = 'approved' and w.archived_at is null
  left join public.family_unit_members fum on fum.family_unit_id = fu.id
  where fu.status = 'approved';
$$;
