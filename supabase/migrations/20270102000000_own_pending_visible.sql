-- What a member sends is shown to him in its own place while it waits for review, and to nobody else; once rejected it is gone.
--
-- The shown_* views are the approved records plus the reader's own waiting ones, presented as approved so that the reading functions
-- need no second rule. They run with the reader's rights, and the waiting part is also tied to auth.uid() inside the view: an
-- administrator, who may read every waiting record, still does not meet other people's in the tree. Functions that write shared
-- data (lineages, areas, statistics) keep reading the approved records only.
--
-- Backup scope: views and functions only, no new tables or columns.

begin;

drop policy "Authenticated can read approved people; admins can review pendi" on public.people;
create policy "Authenticated can read approved people; admins can review pendi" on public.people for select to authenticated using (
  status = 'approved'
  or (status = 'pending' and created_by = (select auth.uid()))
  or (status <> 'archived' and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active' and p.role in ('admin', 'super_admin')))
);
create policy "Members can read people on their own waiting events" on public.event_people for select to authenticated using (
  exists (select 1 from public.events e where e.id = event_people.event_id and e.status = 'pending' and e.created_by = (select auth.uid()))
);

create function public.my_pending_edits_v1()
returns table (record_id uuid, data jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select r.record_id, r.proposed_data from public.content_edit_requests r where r.entity_type = 'people' and r.status = 'pending' and r.requested_by = auth.uid();
$$;
revoke all on function public.my_pending_edits_v1() from public;
grant execute on function public.my_pending_edits_v1() to anon, authenticated;

create view public.shown_people with (security_invoker = true) as
  select p.id, p.full_name, p.family_id, p.gender, p.birth_year, p.is_deceased, p.death_date, p.description, p.status, p.created_by, p.created_at, p.updated_at, p.is_verified, p.archived_at, p.photo_url
  from public.people p where p.status = 'approved' and p.id <> all (array(select e.record_id from public.my_pending_edits_v1() e))
  union all
  select p.id, coalesce(nullif(trim(e.data ->> 'full_name'), ''), p.full_name), p.family_id, case when e.data ? 'gender' then nullif(e.data ->> 'gender', '') else p.gender end,
    case when e.data ? 'birth_year' then nullif(e.data ->> 'birth_year', '')::integer else p.birth_year end, coalesce((e.data ->> 'is_deceased')::boolean, p.is_deceased),
    case when e.data ? 'death_date' then nullif(e.data ->> 'death_date', '')::date else p.death_date end, case when e.data ? 'description' then nullif(trim(e.data ->> 'description'), '') else p.description end,
    p.status, p.created_by, p.created_at, p.updated_at, p.is_verified, p.archived_at, p.photo_url
  from public.my_pending_edits_v1() e join public.people p on p.id = e.record_id where p.status = 'approved'
  union all
  select p.id, p.full_name, p.family_id, p.gender, p.birth_year, p.is_deceased, p.death_date, p.description, 'approved'::text, p.created_by, p.created_at, p.updated_at, p.is_verified, p.archived_at, p.photo_url
  from public.people p where p.status = 'pending' and p.created_by = (select auth.uid());

create view public.shown_relationships with (security_invoker = true) as
  select r.id, r.source_person_id, r.target_person_id, r.relation_type, r.notes, r.status, r.created_by, r.created_at from public.person_relationships r where r.status = 'approved'
  union all
  select r.id, r.source_person_id, r.target_person_id, r.relation_type, r.notes, 'approved'::text, r.created_by, r.created_at from public.person_relationships r where r.status = 'pending' and r.created_by = (select auth.uid());

create view public.shown_parent_edges with (security_invoker = true) as
  with reader as (select auth.uid() as id)
  select case when r.relation_type = 'parent' then r.source_person_id else r.target_person_id end as parent_id, case when r.relation_type = 'parent' then r.target_person_id else r.source_person_id end as child_id
  from public.person_relationships r
    join public.people a on a.id = r.source_person_id and (a.status = 'approved' or (a.status = 'pending' and a.created_by = (select id from reader)))
    join public.people b on b.id = r.target_person_id and (b.status = 'approved' or (b.status = 'pending' and b.created_by = (select id from reader)))
  where r.relation_type in ('parent', 'child') and (r.status = 'approved' or (r.status = 'pending' and r.created_by = (select id from reader)));

-- Units are made when a marriage is approved; a waiting marriage stands in for one under its own id.
create view public.shown_family_units with (security_invoker = true) as
  select u.id, u.husband_person_id, u.wife_person_id, u.display_name, u.status from public.family_units u where u.status = 'approved'
  union all
  select r.id, h.id, w.id, 'أسرة ' || h.full_name, 'approved'::text
  from public.person_relationships r
    join public.people h on h.id in (r.source_person_id, r.target_person_id) and h.gender = 'male'
    join public.people w on w.id in (r.source_person_id, r.target_person_id) and w.gender = 'female'
  where r.relation_type = 'spouse' and ((r.status = 'pending' and r.created_by = (select auth.uid())) or r.source_person_id = any (array(select m.id from public.people m where m.status = 'pending' and m.created_by = (select auth.uid()))) or r.target_person_id = any (array(select m.id from public.people m where m.status = 'pending' and m.created_by = (select auth.uid()))))
    and (r.status = 'approved' or (r.status = 'pending' and r.created_by = (select auth.uid())))
    and (h.status = 'approved' or (h.status = 'pending' and h.created_by = (select auth.uid()))) and (w.status = 'approved' or (w.status = 'pending' and w.created_by = (select auth.uid())))
    and not exists (select 1 from public.family_units u where u.status = 'approved' and u.husband_person_id = h.id and u.wife_person_id = w.id);

create view public.shown_family_members with (security_invoker = true) as
  select u.id as family_unit_id, u.husband_person_id as person_id, 'husband'::text as member_role, 0 as generation from public.shown_family_units u
  union all select u.id, u.wife_person_id, 'wife'::text, 0 from public.shown_family_units u
  union select u.id, h.child_id, 'child'::text, 1 from public.shown_family_units u join public.shown_parent_edges h on h.parent_id = u.husband_person_id join public.shown_parent_edges w on w.parent_id = u.wife_person_id and w.child_id = h.child_id;

revoke all on public.shown_people, public.shown_relationships, public.shown_parent_edges, public.shown_family_units, public.shown_family_members from public, anon, authenticated;
grant select on public.shown_people, public.shown_relationships, public.shown_parent_edges, public.shown_family_units, public.shown_family_members to anon, authenticated;

-- The reading functions keep their text and read the views instead. The last three check whom a new record is attached to:
-- a member can go on building on what he has just sent. Only FROM and JOIN are changed, so nothing is ever written to a view.
do $do$
declare
  f record;
  v_old text;
  v_new text;
  v_done integer := 0;
  v_names constant text[] := array['get_person_kinship', 'get_person_extended_kinship', 'get_person_ancestors', 'get_person_lineage_context', 'get_lineage_descendants', 'get_lineage_overview', 'get_lineage_children_v2',
    'get_lineage_households_v2', 'list_households_v1', 'list_person_scope_context_v1', 'get_kinship_relationship', 'get_kinship_path', 'get_kinship_paths_v1', 'search_directory_people', 'search_people_names', 'search_people_names_v2', 'find_similar_people',
    'create_person_in_context', 'link_person_in_context', 'create_event_with_people'];
begin
  for f in select p.oid, p.proname from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (v_names) loop
    v_old := pg_catalog.pg_get_functiondef(f.oid);
    v_new := regexp_replace(v_old, '\m(from|join)(\s+)public\.people\M', '\1\2public.shown_people', 'gi');
    v_new := regexp_replace(v_new, '\m(from|join)(\s+)public\.canonical_parent_edges\M', '\1\2public.shown_parent_edges', 'gi');
    v_new := regexp_replace(v_new, '\m(from|join)(\s+)public\.family_units\M', '\1\2public.shown_family_units', 'gi');
    v_new := regexp_replace(v_new, '\m(from|join)(\s+)public\.family_unit_members\M', '\1\2public.shown_family_members', 'gi');
    if f.proname not in ('create_person_in_context', 'link_person_in_context', 'create_event_with_people') then
      v_new := regexp_replace(v_new, '\m(from|join)(\s+)public\.person_relationships\M', '\1\2public.shown_relationships', 'gi');
    end if;
    if f.proname = 'get_lineage_households_v2' then
      -- It joins the whole set of units to the edges: read once, the way it already reads the edges, or the planner loops.
      v_new := regexp_replace(regexp_replace(v_new, 'public\.shown_family_units', 'fam', 'g'), '\mwith edges as materialized', 'with fam as materialized (select * from public.shown_family_units), edges as materialized');
    end if;
    if v_new = v_old then raise exception 'Nothing to change in %', f.proname; end if;
    execute v_new;
    v_done := v_done + 1;
  end loop;
  if v_done <> cardinality(v_names) then raise exception 'Expected % functions, changed %', cardinality(v_names), v_done; end if;
end;
$do$;
alter function public.get_lineage_households_v2(uuid) set jit = off;

-- Everything of the reader's that waits, so that the app can mark it.
create function public.my_pending_v1()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'people', coalesce((select jsonb_agg(p.id) from public.people p where p.created_by = auth.uid() and p.status = 'pending' and p.archived_at is null), '[]'::jsonb),
    'ties', coalesce((select jsonb_agg(jsonb_build_array(r.source_person_id, r.target_person_id)) from public.person_relationships r where r.created_by = auth.uid() and r.status = 'pending'), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(e.id) from public.events e where e.created_by = auth.uid() and e.status = 'pending'), '[]'::jsonb),
    'edits', coalesce((select jsonb_agg(jsonb_build_object('type', r.entity_type, 'id', r.record_id, 'data', r.proposed_data)) from public.content_edit_requests r where r.requested_by = auth.uid() and r.status = 'pending' and r.entity_type in ('people', 'events')), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', r.person_id, 'image', r.image_data)) from public.person_photo_requests r where r.requested_by = auth.uid() and r.status = 'pending'), '[]'::jsonb));
$$;
revoke all on function public.my_pending_v1() from public, anon;
grant execute on function public.my_pending_v1() to authenticated;

-- «طلباتي»: the names he wrote himself, his pictures too, and rejected requests only where he asks for them.
create or replace function public.list_my_submission_activity(p_status text default null, p_limit integer default 11, p_offset integer default 0)
returns table (id uuid, item_type text, entity_type text, record_id uuid, title text, subtitle text, status text, review_note text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_status text := nullif(trim(coalesce(p_status, '')), '');
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if v_status is not null and v_status not in ('pending', 'approved', 'rejected') then raise exception 'Invalid activity status'; end if;
  return query
  with activity as (
    select p.id, 'person'::text as item_type, 'people'::text as entity_type, p.id as record_id, p.full_name::text as title, 'إضافة شخص'::text as subtitle, p.status::text as status, null::text as review_note, p.created_at
    from public.people p where p.created_by = v_user_id
    union all
    select e.id, 'event', 'events', e.id, e.title, case e.event_type when 'death' then 'وفاة وعزاء' when 'wedding' then 'زواج' when 'birth' then 'مولود' when 'naming' then 'سماية' when 'graduation' then 'تخرج ونجاح' when 'memory' then 'ذكرى' when 'community' then 'خبر عام' else 'مناسبة' end, e.status, null, e.created_at
    from public.events e where e.created_by = v_user_id
    union all
    select r.id, 'relationship', 'person_relationships', r.source_person_id, coalesce(s.full_name, 'شخص') || ' و' || coalesce(t.full_name, 'شخص'),
      case r.relation_type when 'parent' then 'صلة والد أو والدة' when 'child' then 'صلة ابن أو ابنة' when 'spouse' then 'صلة زواج' when 'sibling' then 'صلة أخوة' else 'صلة قرابة' end, r.status, null, r.created_at
    from public.person_relationships r left join public.people s on s.id = r.source_person_id left join public.people t on t.id = r.target_person_id where r.created_by = v_user_id
    union all
    select c.id, 'edit', c.entity_type, c.record_id, coalesce(case c.entity_type when 'people' then (select p.full_name from public.people p where p.id = c.record_id) when 'events' then (select e.title from public.events e where e.id = c.record_id) end, 'طلب تعديل'),
      concat_ws('، ', case c.entity_type when 'people' then 'تعديل بيانات' when 'events' then 'تعديل خبر' when 'person_relationships' then 'تعديل صلة قرابة' else 'تعديل سجل' end, nullif(c.proposed_data ->> 'full_name', ''), nullif(c.proposed_data ->> 'title', '')), c.status, c.review_note, c.created_at
    from public.content_edit_requests c where c.requested_by = v_user_id
    union all
    select l.id, 'account_link', 'people', l.person_id, coalesce(p.full_name, 'ربط الحساب بسجل شخص'), 'طلب ربط الحساب بالشخص', l.status, null, l.created_at
    from public.account_link_requests l left join public.people p on p.id = l.person_id where l.user_id = v_user_id
    union all
    select q.id, 'relationship_change', 'person_relationships', coalesce(q.source_person_id, q.target_person_id), coalesce(q.source_name, 'شخص') || ' و' || coalesce(q.target_name, 'شخص'),
      case q.action when 'delete' then 'طلب حذف صلة قرابة' else 'طلب تعديل صلة قرابة' end, q.status, q.review_note, q.created_at
    from public.relationship_change_requests q where q.requested_by = v_user_id
    union all
    select h.id, 'photo', 'people', h.person_id, coalesce(p.full_name, 'شخص'), 'صورة شخصية', h.status, null, h.created_at
    from public.person_photo_requests h left join public.people p on p.id = h.person_id where h.requested_by = v_user_id
  )
  select a.id, a.item_type, a.entity_type, a.record_id, a.title, a.subtitle, a.status, a.review_note, a.created_at
  from activity a where (v_status is null and a.status in ('pending', 'approved')) or a.status = v_status
  order by a.created_at desc, a.id limit greatest(1, least(coalesce(p_limit, 11), 40)) offset greatest(0, coalesce(p_offset, 0));
end;
$$;

notify pgrst, 'reload schema';

commit;
