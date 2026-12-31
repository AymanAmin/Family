-- One registered family for each forefather, counted through the men only.
--
-- Families were called overlapping whenever a daughter had married into another one, which in a village is always. Now
-- two families meet only when they share a forefather. An administrator settles such a case in one step: one family
-- stays, rises to that forefather, and takes in the others with their branches and the people attached to them.
--
-- Backup scope: no new tables or columns. A merged family keeps its row as 'rejected', so backups stay valid.

begin;

create or replace function private.refresh_lineage_structure(
  p_lineage_id uuid,
  p_reason text default 'relationship_change'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lineage public.lineages%rowtype;
  v_anchor public.people%rowtype;
  v_candidate uuid;
  v_candidate_name text;
  v_next_father uuid;
  v_next_father_name text;
  v_male_parent_count integer;
  v_path uuid[];
  v_old_root uuid;
  v_old_root_name text;
  v_new_display_name text;
  v_note text := 'متزامن مع بيانات النسب الحالية.';
  v_steps integer := 0;
begin
  select * into v_lineage
  from public.lineages l
  where l.id = p_lineage_id
    and l.status = 'approved'
  for update;

  if not found or not v_lineage.auto_sync_enabled then
    return;
  end if;

  select * into v_anchor
  from public.people p
  where p.id = v_lineage.anchor_person_id
    and p.status = 'approved'
    and p.archived_at is null;

  if not found then
    update public.lineages
    set sync_state = 'needs_review',
        sync_note = 'الشخص المرجعي للأصل غير نشط أو مؤرشف.',
        last_synced_at = now()
    where id = p_lineage_id;
    return;
  end if;

  v_candidate := v_anchor.id;
  v_path := array[v_anchor.id]::uuid[];

  loop
    exit when v_steps >= 20;

    select count(*)::integer,
           min(p.id::text)::uuid,
           min(p.full_name)
      into v_male_parent_count, v_next_father, v_next_father_name
    from public.canonical_parent_edges e
    join public.people p on p.id = e.parent_id
    where e.child_id = v_candidate
      and p.status = 'approved'
      and p.archived_at is null
      and p.gender = 'male';

    if v_male_parent_count = 0 then
      exit;
    end if;

    if v_male_parent_count > 1 then
      update public.lineages
      set sync_state = 'needs_review',
          sync_note = 'يوجد أكثر من أب مسجل في مسار الأصل؛ لم يتم تغيير الجد الأعلى تلقائيًا.',
          last_synced_at = now()
      where id = p_lineage_id;
      return;
    end if;

    if v_next_father = any(v_path) then
      update public.lineages
      set sync_state = 'needs_review',
          sync_note = 'تم اكتشاف دورة في سلسلة الآباء؛ أوقف التحديث التلقائي لهذا الأصل مؤقتًا.',
          last_synced_at = now()
      where id = p_lineage_id;
      return;
    end if;

    v_candidate := v_next_father;
    v_candidate_name := v_next_father_name;
    v_path := array_append(v_path, v_candidate);
    v_steps := v_steps + 1;
  end loop;

  -- Two registered families under one forefather, or a name chosen by hand: a person decides what it becomes.
  if v_candidate <> v_lineage.root_person_id and v_lineage.display_name <> 'عائلة ' || coalesce((select p.full_name from public.people p where p.id = v_lineage.root_person_id), '') then
    update public.lineages
    set sync_state = 'needs_review', sync_note = 'له أب أعلى مسجل، والاسم مختار يدويًا.', last_synced_at = now()
    where id = p_lineage_id;
    return;
  end if;
  if v_candidate <> v_anchor.id and exists (
    select 1 from public.lineages o where o.status = 'approved' and o.id <> p_lineage_id and o.root_person_id in (select l.id from private.paternal_line(v_candidate) l(id))
  ) then
    update public.lineages
    set sync_state = 'needs_review', sync_note = 'تشترك مع عائلة مسجلة أخرى في جد واحد.', last_synced_at = now()
    where id = p_lineage_id;
    return;
  end if;

  select p.full_name into v_candidate_name
  from public.people p where p.id = v_candidate;

  v_old_root := v_lineage.root_person_id;
  select p.full_name into v_old_root_name from public.people p where p.id = v_old_root;

  v_new_display_name := v_lineage.display_name;
  if v_lineage.display_name = 'عائلة ' || coalesce(v_old_root_name,'') then
    v_new_display_name := 'عائلة ' || v_candidate_name;
  end if;

  update public.lineages
  set root_person_id = v_candidate,
      display_name = v_new_display_name,
      root_source = case when v_candidate = anchor_person_id then 'approved' else 'auto_sync' end,
      sync_state = 'synced',
      sync_note = case
        when v_candidate = anchor_person_id then 'لا يوجد أب أعلى واضح فوق الأصل المعتمد حاليًا.'
        when v_candidate <> v_old_root then 'تم تحديث الجد الأعلى تلقائيًا إلى ' || v_candidate_name || '.'
        else 'متزامن مع أعلى أب معروف: ' || v_candidate_name || '.'
      end,
      last_synced_at = now()
  where id = p_lineage_id;

  update public.lineage_branches
  set is_current = false,
      updated_at = now()
  where lineage_id = p_lineage_id
    and is_current = true;

  insert into public.lineage_branches(
    lineage_id, branch_person_id, display_name, status,
    created_by, approved_by, approved_at, is_current, sync_source
  )
  select
    p_lineage_id,
    child.id,
    'فرع ' || child.full_name,
    'approved',
    v_lineage.created_by,
    coalesce(v_lineage.approved_by, v_lineage.created_by),
    coalesce(v_lineage.approved_at, now()),
    true,
    'auto'
  from public.canonical_parent_edges e
  join public.people child on child.id = e.child_id
  where e.parent_id = v_candidate
    and child.status = 'approved'
    and child.archived_at is null
  on conflict (lineage_id, branch_person_id) do update
  set display_name = case
        when public.lineage_branches.sync_source = 'manual' then public.lineage_branches.display_name
        else excluded.display_name
      end,
      status = 'approved',
      approved_by = excluded.approved_by,
      approved_at = excluded.approved_at,
      is_current = true,
      sync_source = case
        when public.lineage_branches.sync_source = 'manual' then 'manual'
        else 'auto'
      end,
      updated_at = now();
end;
$$;
revoke all on function private.refresh_lineage_structure(uuid, text) from public, anon, authenticated;

create function public.get_family_roots_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(private.active_role(auth.uid()), '') not in ('admin', 'super_admin') then raise exception 'Administrator access required' using errcode = '42501'; end if;
  return (
    with recursive person as materialized (
      select p.id, p.full_name, p.gender, jsonb_build_object('id', p.id, 'name', p.full_name, 'gender', p.gender, 'photo', p.photo_url) as card
      from public.people p where p.status = 'approved' and p.archived_at is null
    ), father as materialized (
      select distinct e.parent_id, e.child_id from public.canonical_parent_edges e join person f on f.id = e.parent_id and f.gender = 'male' join person k on k.id = e.child_id
    ), under(top, id, depth) as (
      select p.id, p.id, 0 from person p where not exists (select 1 from father f where f.child_id = p.id)
      union all
      select u.top, f.child_id, u.depth + 1 from under u join father f on f.parent_id = u.id where u.depth < 40
    ), size as materialized (
      select u.top, count(distinct u.id)::integer - 1 as people, max(u.depth) as generations from under u group by u.top
    ), family as materialized (
      select l.id, l.display_name, l.root_person_id, r.card as root, u.top from public.lineages l join person r on r.id = l.root_person_id
        join (select distinct on (id) id, top from under order by id, depth desc) u on u.id = l.root_person_id where l.status = 'approved'
    ), shared as materialized (
      select f.top, count(*) as n, bool_and(f.root_person_id = f.top) as settled, jsonb_agg(jsonb_build_object('id', f.id, 'name', f.display_name, 'root', f.root) order by f.display_name) as families
      from family f group by f.top
    ), about as (
      select s.top, p.full_name, s.people, s.generations, jsonb_build_object('top', p.card, 'people', s.people, 'generations', s.generations,
        'children', (select coalesce(jsonb_agg(k.full_name order by k.full_name), '[]'::jsonb) from father f join person k on k.id = f.child_id where f.parent_id = s.top)) as info
      from size s join person p on p.id = s.top where p.gender = 'male'
    )
    select jsonb_build_object(
      'decisions', coalesce((select jsonb_agg(a.info || jsonb_build_object('families', s.families) order by a.people desc) from shared s join about a on a.top = s.top where s.n > 1 or not s.settled), '[]'::jsonb),
      'unnamed', coalesce((select jsonb_agg(a.info order by a.people desc, a.full_name) from about a where not exists (select 1 from shared s where s.top = a.top) and (a.people >= 5 or a.generations >= 2)), '[]'::jsonb),
      'families', coalesce((select jsonb_agg(a.info || jsonb_build_object('families', s.families) order by a.people desc, a.full_name) from shared s join about a on a.top = s.top where s.n = 1 and s.settled), '[]'::jsonb))
  );
end;
$$;
revoke all on function public.get_family_roots_v1() from public, anon;
grant execute on function public.get_family_roots_v1() to authenticated;

-- Registers, renames, raises or merges: whatever it takes for this forefather to have exactly one family.
create function public.settle_family_root_v1(p_root_person_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_line uuid[];
  v_keep uuid;
  v_others uuid[];
begin
  if coalesce(private.active_role(auth.uid()), '') not in ('admin', 'super_admin') then raise exception 'Administrator access required' using errcode = '42501'; end if;
  if char_length(v_name) not between 3 and 120 then raise exception 'Invalid name'; end if;
  if not exists (select 1 from public.people p where p.id = p_root_person_id and p.status = 'approved' and p.archived_at is null and p.gender = 'male') then raise exception 'Person not found'; end if;
  perform pg_advisory_xact_lock(hashtext('public.lineages'));
  if exists (select 1 from public.canonical_parent_edges e join public.people f on f.id = e.parent_id and f.gender = 'male' where e.child_id = p_root_person_id) then raise exception 'NOT_TOP'; end if;
  if not exists (select 1 from public.canonical_parent_edges e where e.parent_id = p_root_person_id) then raise exception 'NO_CHILDREN'; end if;

  v_line := array(select l.id from private.paternal_line(p_root_person_id) l(id));
  -- The one already standing on him, else the one most people are attached to, else the oldest.
  select l.id into v_keep from public.lineages l
    where l.root_person_id = p_root_person_id or (l.status = 'approved' and l.root_person_id = any (v_line))
    order by (l.root_person_id = p_root_person_id) desc,
      (select count(*) from public.person_scope_affiliations a where (a.scope_type = 'lineage' and a.scope_id = l.id) or (a.scope_type = 'branch' and a.scope_id in (select b.id from public.lineage_branches b where b.lineage_id = l.id))) desc,
      l.created_at, l.id
    limit 1 for update;

  if v_keep is null then
    insert into public.lineages (root_person_id, anchor_person_id, display_name, status, created_by, approved_by, approved_at, auto_sync_enabled, root_source, sync_state, last_synced_at)
      values (p_root_person_id, p_root_person_id, v_name, 'approved', auth.uid(), auth.uid(), now(), true, 'approved', 'synced', now()) returning id into v_keep;
  else
    v_others := array(select l.id from public.lineages l where l.status = 'approved' and l.id <> v_keep and l.root_person_id = any (v_line));
    update public.lineages l set root_person_id = p_root_person_id, anchor_person_id = p_root_person_id, display_name = v_name, status = 'approved', approved_by = auth.uid(), approved_at = now(),
      auto_sync_enabled = true, root_source = 'approved', sync_state = 'synced', sync_note = null, last_synced_at = now() where l.id = v_keep;

    -- Their branches keep their own ids, so everyone attached to one stays attached.
    update public.lineage_branches b set lineage_id = v_keep, is_current = false
      where b.lineage_id = any (v_others) and not exists (select 1 from public.lineage_branches k where k.lineage_id = v_keep and k.branch_person_id = b.branch_person_id)
        and b.id = (select min(x.id::text)::uuid from public.lineage_branches x where x.lineage_id = any (v_others) and x.branch_person_id = b.branch_person_id);
    update public.person_scope_affiliations a set scope_id = k.id from public.lineage_branches b join public.lineage_branches k on k.lineage_id = v_keep and k.branch_person_id = b.branch_person_id
      where b.lineage_id = any (v_others) and a.scope_type = 'branch' and a.scope_id = b.id
        and not exists (select 1 from public.person_scope_affiliations o where o.person_id = a.person_id and o.scope_type = 'branch' and o.scope_id = k.id and o.affiliation_type = a.affiliation_type);
    update public.moderator_scope_assignments a set scope_id = k.id from public.lineage_branches b join public.lineage_branches k on k.lineage_id = v_keep and k.branch_person_id = b.branch_person_id
      where b.lineage_id = any (v_others) and a.scope_type = 'branch' and a.scope_id = b.id and not exists (select 1 from public.moderator_scope_assignments o where o.user_id = a.user_id and o.scope_type = 'branch' and o.scope_id = k.id);
    update public.events e set scope_id = k.id from public.lineage_branches b join public.lineage_branches k on k.lineage_id = v_keep and k.branch_person_id = b.branch_person_id
      where b.lineage_id = any (v_others) and e.scope_type = 'branch' and e.scope_id = b.id;

    update public.person_scope_affiliations a set scope_id = v_keep where a.scope_type = 'lineage' and a.scope_id = any (v_others)
      and a.id = (select min(x.id::text)::uuid from public.person_scope_affiliations x where x.person_id = a.person_id and x.scope_type = 'lineage' and x.affiliation_type = a.affiliation_type and x.scope_id = any (v_others))
      and not exists (select 1 from public.person_scope_affiliations o where o.person_id = a.person_id and o.scope_type = 'lineage' and o.scope_id = v_keep and o.affiliation_type = a.affiliation_type);
    update public.moderator_scope_assignments a set scope_id = v_keep where a.scope_type = 'lineage' and a.scope_id = any (v_others)
      and a.id = (select min(x.id::text)::uuid from public.moderator_scope_assignments x where x.user_id = a.user_id and x.scope_type = 'lineage' and x.scope_id = any (v_others))
      and not exists (select 1 from public.moderator_scope_assignments o where o.user_id = a.user_id and o.scope_type = 'lineage' and o.scope_id = v_keep);
    update public.events e set scope_id = v_keep where e.scope_type = 'lineage' and e.scope_id = any (v_others);
    update public.lineages l set status = 'rejected', auto_sync_enabled = false, sync_state = 'synced', sync_note = 'ضُمّت إلى ' || v_name || '.' where l.id = any (v_others);
  end if;

  perform private.refresh_lineage_structure(v_keep, 'settled');
  return v_keep;
end;
$$;
revoke all on function public.settle_family_root_v1(uuid, text) from public, anon;
grant execute on function public.settle_family_root_v1(uuid, text) to authenticated;

notify pgrst, 'reload schema';

commit;
