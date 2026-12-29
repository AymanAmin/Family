-- list_households_v1 worked out the lineage of every household before taking one page of them
-- (about 1 second for 240 households). Without a search term, page first and look up lineage
-- only for the rows returned. Results, order, counts, security and signature are unchanged.
create or replace function public.list_households_v1(
  p_query text default null,
  p_limit integer default 8,
  p_offset integer default 0
)
returns table(
  household_id uuid, display_name text, husband_person_id uuid, husband_name text,
  spouse_count bigint, child_count bigint, spouse_names text[],
  lineage_name text, branch_name text, total_count bigint
)
language plpgsql
stable
set search_path to ''
as $function$
#variable_conflict use_column
declare
  v_query text := coalesce(public.normalize_arabic_name(p_query), '');
  v_limit integer := greatest(1, least(coalesce(p_limit, 8), 50));
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if v_query = '' then
    return query
    with household_base as (
      select fu.husband_person_id as husband_id, hp.full_name as husband, count(*)::bigint as spouses,
        array_agg(distinct wp.full_name order by wp.full_name) filter (where wp.full_name is not null) as names
      from public.family_units fu
      join public.people hp on hp.id = fu.husband_person_id and hp.status = 'approved' and hp.archived_at is null
      join public.people wp on wp.id = fu.wife_person_id and wp.status = 'approved' and wp.archived_at is null
      where fu.status = 'approved'
      group by fu.husband_person_id, hp.full_name
    ), children as (
      select cpe.parent_id, count(distinct cpe.child_id)::bigint as total
      from public.canonical_parent_edges cpe
      group by cpe.parent_id
    ), page as (
      select hb.husband_id, hb.husband, hb.spouses, hb.names, coalesce(c.total, 0::bigint) as kids, count(*) over()::bigint as total
      from household_base hb
      left join children c on c.parent_id = hb.husband_id
      order by coalesce(c.total, 0::bigint) desc, hb.husband asc
      limit v_limit offset v_offset
    )
    select p.husband_id, 'أسرة ' || p.husband, p.husband_id, p.husband, p.spouses, p.kids,
      coalesce(p.names, '{}'::text[]), lc.lineage_name, lc.branch_name, p.total
    from page p
    left join lateral (
      select ctx.lineage_name, ctx.branch_name from public.get_person_lineage_context(p.husband_id) ctx limit 1
    ) lc on true
    order by p.kids desc, p.husband asc;
    return;
  end if;

  return query
  with household_base as (
    select fu.husband_person_id as husband_id, hp.full_name as husband, count(*)::bigint as spouses,
      array_agg(distinct wp.full_name order by wp.full_name) filter (where wp.full_name is not null) as names
    from public.family_units fu
    join public.people hp on hp.id = fu.husband_person_id and hp.status = 'approved' and hp.archived_at is null
    join public.people wp on wp.id = fu.wife_person_id and wp.status = 'approved' and wp.archived_at is null
    where fu.status = 'approved'
    group by fu.husband_person_id, hp.full_name
  ), enriched as (
    select hb.*, coalesce((select count(distinct cpe.child_id)::bigint from public.canonical_parent_edges cpe where cpe.parent_id = hb.husband_id), 0::bigint) as kids,
      lc.lineage_name as lineage, lc.branch_name as branch
    from household_base hb
    left join lateral (
      select ctx.lineage_name, ctx.branch_name from public.get_person_lineage_context(hb.husband_id) ctx limit 1
    ) lc on true
  ), filtered as (
    select e.* from enriched e
    where public.normalize_arabic_name(e.husband) ilike '%' || v_query || '%'
       or exists (select 1 from unnest(e.names) s(name) where public.normalize_arabic_name(s.name) ilike '%' || v_query || '%')
       or public.normalize_arabic_name(coalesce(e.lineage, '')) ilike '%' || v_query || '%'
       or public.normalize_arabic_name(coalesce(e.branch, '')) ilike '%' || v_query || '%'
  )
  select f.husband_id, 'أسرة ' || f.husband, f.husband_id, f.husband, f.spouses, f.kids,
    coalesce(f.names, '{}'::text[]), f.lineage, f.branch, count(*) over()::bigint
  from filtered f
  order by f.husband asc, f.kids desc
  limit v_limit offset v_offset;
end;
$function$;
