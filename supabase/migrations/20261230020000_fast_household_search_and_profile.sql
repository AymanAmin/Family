-- Same results, order, security and signatures as before. Both functions read the parent links once
-- instead of once per household or child: family search ~1050 ms to ~20 ms, a family profile ~18 ms to ~2 ms.
CREATE OR REPLACE FUNCTION public.list_households_v1(p_query text DEFAULT NULL::text, p_limit integer DEFAULT 8, p_offset integer DEFAULT 0)
 RETURNS TABLE(household_id uuid, display_name text, husband_person_id uuid, husband_name text, spouse_count bigint, child_count bigint, spouse_names text[], lineage_name text, branch_name text, total_count bigint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_query text := coalesce(public.normalize_arabic_name(p_query), '');
  v_limit integer := greatest(1, least(coalesce(p_limit, 8), 50));
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  return query
  with recursive edges as materialized (
    select ce.parent_id, ce.child_id from public.canonical_parent_edges ce
  ), children as (
    select e.parent_id, count(distinct e.child_id)::bigint as total from edges e group by e.parent_id
  ), base as (
    select fu.husband_person_id as husband_id, hp.full_name as husband, count(*)::bigint as spouses,
      array_agg(distinct wp.full_name order by wp.full_name) as names
    from public.family_units fu
    join public.people hp on hp.id = fu.husband_person_id and hp.status = 'approved' and hp.archived_at is null
    join public.people wp on wp.id = fu.wife_person_id and wp.status = 'approved' and wp.archived_at is null
    where fu.status = 'approved'
    group by fu.husband_person_id, hp.full_name
  ), fathers as materialized (
    select e.child_id, e.parent_id from edges e
    join public.people p on p.id = e.parent_id and p.status = 'approved' and p.archived_at is null and p.gender = 'male'
  ), ancestry(start_id, person_id, generation, path) as (
    select b.husband_id, b.husband_id, 0, array[b.husband_id]::uuid[] from base b
    union all
    select a.start_id, f.parent_id, a.generation + 1, a.path || f.parent_id
    from ancestry a join fathers f on f.child_id = a.person_id
    where a.generation < 20 and not (f.parent_id = any(a.path))
  ), found as (
    select a.start_id, a.generation, l.id as lineage_id, l.display_name as lineage, l.root_person_id,
      case when a.generation = 0 then l.root_person_id else a.path[a.generation] end as branch_id
    from ancestry a join public.lineages l on l.root_person_id = a.person_id and l.status = 'approved'
  ), context as (
    select distinct on (f.start_id) f.start_id, f.lineage,
      case when f.generation = 0 then rootp.full_name else coalesce(lb.display_name, branchp.full_name) end as branch
    from found f
    join public.people rootp on rootp.id = f.root_person_id and rootp.status = 'approved' and rootp.archived_at is null
    left join public.people branchp on branchp.id = f.branch_id
    left join public.lineage_branches lb on lb.lineage_id = f.lineage_id and lb.branch_person_id = f.branch_id
      and lb.status = 'approved' and lb.is_current = true
    order by f.start_id, f.generation desc, f.lineage
  ), matched as (
    select b.*, coalesce(c.total, 0::bigint) as kids, x.lineage, x.branch
    from base b
    left join children c on c.parent_id = b.husband_id
    left join context x on x.start_id = b.husband_id
    where v_query = ''
       or public.normalize_arabic_name(b.husband) ilike '%' || v_query || '%'
       or exists (select 1 from unnest(b.names) s(name) where public.normalize_arabic_name(s.name) ilike '%' || v_query || '%')
       or public.normalize_arabic_name(coalesce(x.lineage, '')) ilike '%' || v_query || '%'
       or public.normalize_arabic_name(coalesce(x.branch, '')) ilike '%' || v_query || '%'
  )
  select m.husband_id, 'أسرة ' || m.husband, m.husband_id, m.husband, m.spouses, m.kids, m.names, m.lineage, m.branch, count(*) over()::bigint
  from matched m
  order by case when v_query = '' then null else m.husband end asc nulls last, m.kids desc, m.husband asc
  limit v_limit offset v_offset;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_lineage_households_v2(p_person_id uuid)
 RETURNS TABLE(family_unit_id uuid, family_display_name text, spouse_person_id uuid, spouse_name text, spouse_gender text, child_person_id uuid, child_name text, child_gender text, child_direct_child_count bigint, child_has_children boolean, child_spouses jsonb, group_type text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with edges as materialized (
    select ce.parent_id, ce.child_id from public.canonical_parent_edges ce
  ), unit_children as materialized (
    select fu.id as family_unit_id, h.child_id
    from public.family_units fu
    join edges h on h.parent_id = fu.husband_person_id
    join edges w on w.parent_id = fu.wife_person_id and w.child_id = h.child_id
    where fu.status = 'approved'
  ), units as (
    select fu.id, fu.display_name, spouse.id as spouse_id, spouse.full_name as spouse_name, spouse.gender as spouse_gender
    from public.family_units fu
    join public.people spouse on spouse.id = case when fu.husband_person_id = p_person_id then fu.wife_person_id else fu.husband_person_id end
    where fu.status = 'approved' and (fu.husband_person_id = p_person_id or fu.wife_person_id = p_person_id)
      and spouse.status = 'approved' and spouse.archived_at is null
  ), rows as (
    select u.id as unit_id, u.display_name as unit_name, u.spouse_id, u.spouse_name, u.spouse_gender,
      child.id as child_id, child.full_name as child_name, child.gender as child_gender, 'family_unit'::text as kind
    from units u
    left join unit_children uc on uc.family_unit_id = u.id
    left join public.people child on child.id = uc.child_id and child.status = 'approved' and child.archived_at is null
    union all
    select null, null, null, null, null, child.id, child.full_name, child.gender, 'unassigned'
    from edges e
    join public.people child on child.id = e.child_id
    where e.parent_id = p_person_id
      and not exists (
        select 1 from public.family_units fu join unit_children uc on uc.family_unit_id = fu.id and uc.child_id = child.id
        where fu.status = 'approved' and (fu.husband_person_id = p_person_id or fu.wife_person_id = p_person_id)
      )
  )
  select r.unit_id, r.unit_name, r.spouse_id, r.spouse_name, r.spouse_gender, r.child_id, r.child_name, r.child_gender,
    case when r.child_id is null then 0::bigint else (select count(*)::bigint from edges e where e.parent_id = r.child_id) end,
    case when r.child_id is null then false else exists (select 1 from edges e where e.parent_id = r.child_id) end,
    case when r.child_id is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'family_unit_id', fu.id, 'person_id', s.id, 'full_name', s.full_name, 'gender', s.gender, 'display_name', fu.display_name,
        'child_count', (select count(*)::bigint from unit_children uc where uc.family_unit_id = fu.id)
      ) order by s.full_name, fu.id)
      from public.family_units fu
      join public.people s on s.id = case when fu.husband_person_id = r.child_id then fu.wife_person_id else fu.husband_person_id end
      where fu.status = 'approved' and (fu.husband_person_id = r.child_id or fu.wife_person_id = r.child_id)
        and s.status = 'approved' and s.archived_at is null
    ), '[]'::jsonb) end,
    r.kind
  from rows r
  order by case when r.kind = 'family_unit' then 0 else 1 end, r.spouse_name nulls last, r.unit_id nulls last, r.child_name nulls last
$function$
;
