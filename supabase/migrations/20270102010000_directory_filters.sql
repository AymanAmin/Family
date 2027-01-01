-- The people directory with filters: area first, then gender, life status, photo, verified, and order.
--
-- One answer carries the page, its exact count, and how many people each area has under the other filters, so that no choice
-- leads to an empty list. Runs with the reader's rights and reads the same records as the search it replaces.
--
-- Backup scope: no new tables or columns.

begin;

create function public.get_directory_v1(p_query text default null, p_filters jsonb default '{}'::jsonb, p_limit integer default 13, p_offset integer default 0)
returns jsonb
language plpgsql
stable
set search_path = 'public', 'extensions'
as $$
declare
  v_query text := coalesce(public.normalize_arabic_name(p_query), '');
  v_filters jsonb := coalesce(p_filters, '{}'::jsonb);
  v_area text := nullif(v_filters ->> 'area', '');
  v_no_area boolean := coalesce(v_filters ->> 'no_area', '') = 'true';
  v_gender text := nullif(v_filters ->> 'gender', '');
  v_life text := nullif(v_filters ->> 'life', '');
  v_photo boolean := coalesce(v_filters ->> 'photo', '') = 'true';
  v_verified boolean := coalesce(v_filters ->> 'verified', '') = 'true';
  v_by_name boolean := coalesce(v_filters ->> 'sort', '') = 'name';
begin
  return (
    with base as materialized (
      select s.id, s.full_name, s.gender, s.birth_year, s.is_deceased, s.is_verified, s.description, s.status, s.family_id, s.created_by, s.created_at, a.area_name,
        case when v_query = '' then 0 else similarity(public.normalize_arabic_name(s.full_name), v_query) end as close
      from public.shown_people s join public.people a on a.id = s.id
      where s.status = 'approved' and s.archived_at is null
        and (v_query = '' or public.normalize_arabic_name(s.full_name) ilike '%' || v_query || '%' or public.normalize_arabic_name(s.full_name) % v_query)
        and (v_gender is null or s.gender = v_gender)
        and (v_life is null or s.is_deceased = (v_life = 'dead'))
        and (not v_photo or s.photo_url is not null)
        and (not v_verified or s.is_verified)
    ), listed as (
      select b.* from base b where (v_area is null or b.area_name = v_area) and (not v_no_area or b.area_name is null)
    ), page as (
      select l.*, row_number() over (order by case when v_by_name then 0 else l.close end desc, case when not v_by_name and v_query = '' then l.created_at end desc, l.full_name, l.id) as place
      from listed l order by place limit greatest(1, least(coalesce(p_limit, 13), 40)) offset greatest(0, coalesce(p_offset, 0))
    )
    select jsonb_build_object(
      'total', (select count(*) from listed),
      'rows', coalesce((select jsonb_agg(to_jsonb(p) - 'place' - 'close' order by p.place) from page p), '[]'::jsonb),
      'areas', coalesce((select jsonb_agg(jsonb_build_object('name', g.area_name, 'count', g.n) order by g.n desc, g.area_name) from (select b.area_name, count(*) as n from base b where b.area_name is not null group by b.area_name) g), '[]'::jsonb),
      'no_area', (select count(*) from base b where b.area_name is null))
  );
end;
$$;
revoke all on function public.get_directory_v1(text, jsonb, integer, integer) from public;
grant execute on function public.get_directory_v1(text, jsonb, integer, integer) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
