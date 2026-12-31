-- A role between member and moderator: 'trusted_contributor' («مساهم مباشر»).
-- What he adds is published at once, and he changes his own additions and his own record without review.
-- He reviews nothing, and never changes or deletes what others added. Families and photos still wait for an administrator.
--
-- Backup scope: no table or column is added. The role is a value in profiles, which is already backed up;
-- a restore runs without a signed-in user, so the trigger below leaves restored rows as they are.

begin;

alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('member', 'verified_member', 'trusted_contributor', 'family_moderator', 'content_moderator', 'admin', 'super_admin'));

-- His own record, or a person he added that has not become someone else's account.
create function private.owns_person_record(p_user_id uuid, p_person_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null and exists (
    select 1 from public.people p
    where p.id = p_person_id
      and (
        exists (select 1 from public.profiles mine where mine.id = p_user_id and mine.account_status = 'active' and mine.linked_person_id = p.id)
        or (p.created_by = p_user_id and not exists (
          select 1 from public.profiles other where other.linked_person_id = p.id and other.account_status = 'active' and other.id <> p_user_id))
      )
  );
$$;
revoke all on function private.owns_person_record(uuid, uuid) from public, anon, authenticated;

-- One rule for every way of adding: the forms, the family questions and quick news all end in these tables.
create function private.publish_direct_contribution()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_new jsonb := to_jsonb(new);
  v_publish boolean := true;
begin
  if v_uid is null or coalesce(private.active_role(v_uid), '') <> 'trusted_contributor' then return new; end if;

  if tg_table_name = 'person_relationships' then
    -- A tie between two people he has nothing to do with changes other people's records: it is reviewed.
    v_publish := private.owns_person_record(v_uid, (v_new ->> 'source_person_id')::uuid)
      or private.owns_person_record(v_uid, (v_new ->> 'target_person_id')::uuid);
  elsif tg_table_name = 'person_family_memberships' then
    v_publish := private.owns_person_record(v_uid, (v_new ->> 'person_id')::uuid);
  elsif tg_table_name = 'people' then
    -- Pictures and the verified mark keep their own review.
    new := jsonb_populate_record(new, '{"photo_url": null, "is_verified": false, "verified_at": null}'::jsonb);
  end if;

  new.created_by := v_uid;
  new.status := case when v_publish then 'approved' else 'pending' end;
  new.approved_by := case when v_publish then v_uid end;
  new.approved_at := case when v_publish then now() end;
  return new;
end;
$$;
revoke all on function private.publish_direct_contribution() from public, anon, authenticated;

-- Named to run before the other triggers of these tables, which read the status.
create trigger direct_contribution before insert on public.people for each row execute function private.publish_direct_contribution();
create trigger direct_contribution before insert on public.events for each row execute function private.publish_direct_contribution();
create trigger direct_contribution before insert on public.person_relationships for each row execute function private.publish_direct_contribution();
create trigger direct_contribution before insert on public.person_family_memberships for each row execute function private.publish_direct_contribution();

create policy "Direct contributors can publish people" on public.people for insert to authenticated
with check (
  created_by = (select auth.uid()) and status = 'approved' and approved_by = (select auth.uid()) and approved_at is not null
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active' and p.role = 'trusted_contributor')
);
create policy "Direct contributors can publish events" on public.events for insert to authenticated
with check (
  created_by = (select auth.uid()) and status = 'approved' and approved_by = (select auth.uid()) and approved_at is not null
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active' and p.role = 'trusted_contributor')
);
create policy "Direct contributors can publish relationships" on public.person_relationships for insert to authenticated
with check (
  created_by = (select auth.uid()) and status = 'approved' and approved_by = (select auth.uid()) and approved_at is not null
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active' and p.role = 'trusted_contributor')
);
create policy "Direct contributors can publish memberships" on public.person_family_memberships for insert to authenticated
with check (
  created_by = (select auth.uid()) and status = 'approved' and approved_by = (select auth.uid()) and approved_at is not null
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active' and p.role = 'trusted_contributor')
);

-- The functions below are unchanged except for the lines that name 'trusted_contributor'.

CREATE OR REPLACE FUNCTION public.set_platform_user_role(p_user_id uuid, p_role text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_previous_role text;v_next_role text;v_linked_person_id uuid;v_is_primary boolean;
begin
 if not private.is_primary_admin(auth.uid()) then raise exception 'Only the primary administrator can change platform roles';end if;
 if p_role not in ('member','trusted_contributor','content_moderator','admin') then raise exception 'Use scope assignment for scoped moderators; verified membership is automatic';end if;
 select p.role,p.linked_person_id,p.is_primary_admin into v_previous_role,v_linked_person_id,v_is_primary from public.profiles p join auth.users u on u.id=p.id where p.id=p_user_id and p.account_status='active' and u.email_confirmed_at is not null for update;
 if v_previous_role is null then raise exception 'Registered user not found';end if;if v_is_primary then raise exception 'The primary administrator role is protected';end if;
 v_next_role:=case when p_role='member' and v_linked_person_id is not null then 'verified_member' else p_role end;
 if v_previous_role='family_moderator' then delete from public.family_moderator_assignments where user_id=p_user_id;delete from public.moderator_scope_assignments where user_id=p_user_id;end if;
 if v_previous_role<>v_next_role then update public.profiles set role=v_next_role,updated_at=now() where id=p_user_id;insert into private.admin_role_audit(target_user_id,previous_role,new_role,changed_by) values(p_user_id,v_previous_role,v_next_role,auth.uid());end if;
 perform private.sync_app_role(p_user_id,v_next_role);return v_next_role;
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_content_edit(p_entity_type text, p_record_id uuid, p_proposed_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_request_id uuid;
  v_owner uuid;
  v_role text;
  v_is_admin boolean := false;
  v_can_edit boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_entity_type not in ('families', 'people', 'events') then
    raise exception 'Unsupported entity type';
  end if;

  if p_proposed_data is null or jsonb_typeof(p_proposed_data) <> 'object' then
    raise exception 'Invalid proposed data';
  end if;

  select p.role
  into v_role
  from public.profiles p
  where p.id = auth.uid()
    and p.account_status = 'active';

  if v_role is null then
    raise exception 'Account is not active';
  end if;

  v_is_admin := v_role in ('admin', 'super_admin');

  if p_entity_type = 'families' then
    select f.created_by into v_owner
    from public.families f
    where f.id = p_record_id;

    v_can_edit := v_owner = auth.uid()
      or v_is_admin
      or (
        v_role = 'family_moderator'
        and private.has_family_moderator_scope(auth.uid(), p_record_id)
      );
  elsif p_entity_type = 'people' then
    select p.created_by into v_owner
    from public.people p
    where p.id = p_record_id;
    v_can_edit := v_owner = auth.uid() or v_is_admin;
  else
    select e.created_by into v_owner
    from public.events e
    where e.id = p_record_id;
    v_can_edit := v_owner = auth.uid() or v_is_admin;
  end if;

  if v_owner is null then
    raise exception 'Record not found';
  end if;

  if not v_can_edit then
    raise exception 'You are not allowed to edit this record';
  end if;

  -- A direct contributor saves changes to his own additions at once; everything else still waits for review.
  if v_role = 'trusted_contributor' then
    v_is_admin := (p_entity_type = 'events' and v_owner = auth.uid())
      or (p_entity_type = 'people' and private.owns_person_record(auth.uid(), p_record_id));
  end if;

  if v_is_admin then
    if p_entity_type = 'families' then
      update public.families
      set
        name = case when p_proposed_data ? 'name' then trim(p_proposed_data ->> 'name') else name end,
        description = case when p_proposed_data ? 'description' then nullif(trim(p_proposed_data ->> 'description'), '') else description end,
        origin_place = case when p_proposed_data ? 'origin_place' then nullif(trim(p_proposed_data ->> 'origin_place'), '') else origin_place end,
        updated_at = now()
      where id = p_record_id;
    elsif p_entity_type = 'people' then
      update public.people
      set
        full_name = case when p_proposed_data ? 'full_name' then trim(p_proposed_data ->> 'full_name') else full_name end,
        gender = case when p_proposed_data ? 'gender' then nullif(p_proposed_data ->> 'gender', '') else gender end,
        birth_year = case when p_proposed_data ? 'birth_year' then nullif(p_proposed_data ->> 'birth_year', '')::integer else birth_year end,
        is_deceased = case when p_proposed_data ? 'is_deceased' then coalesce((p_proposed_data ->> 'is_deceased')::boolean, false) else is_deceased end,
        death_date = case when p_proposed_data ? 'death_date' then nullif(p_proposed_data ->> 'death_date', '')::date else death_date end,
        description = case when p_proposed_data ? 'description' then nullif(trim(p_proposed_data ->> 'description'), '') else description end,
        updated_at = now()
      where id = p_record_id;
    else
      update public.events
      set
        event_type = case when p_proposed_data ? 'event_type' then p_proposed_data ->> 'event_type' else event_type end,
        title = case when p_proposed_data ? 'title' then trim(p_proposed_data ->> 'title') else title end,
        description = case when p_proposed_data ? 'description' then nullif(trim(p_proposed_data ->> 'description'), '') else description end,
        event_date = case when p_proposed_data ? 'event_date' then nullif(p_proposed_data ->> 'event_date', '')::date else event_date end,
        location_name = case when p_proposed_data ? 'location_name' then nullif(trim(p_proposed_data ->> 'location_name'), '') else location_name end,
        family_id = case when p_proposed_data ? 'family_id' then nullif(p_proposed_data ->> 'family_id', '')::uuid else family_id end,
        updated_at = now()
      where id = p_record_id;
    end if;

    return null;
  end if;

  insert into public.content_edit_requests(entity_type, record_id, proposed_data, requested_by)
  values (p_entity_type, p_record_id, p_proposed_data, auth.uid())
  returning id into v_request_id;

  return v_request_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_my_person_v1(p_full_name text, p_gender text, p_birth_year integer, p_description text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role text := coalesce(private.active_role(auth.uid()), '');
  v_person public.people%rowtype;
  v_name text := regexp_replace(trim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_gender text := nullif(trim(coalesce(p_gender, '')), '');
  v_about text := nullif(trim(coalesce(p_description, '')), '');
  v_ask jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or v_role = '' then raise exception 'Authentication required'; end if;
  select p.* into v_person from public.people p join public.profiles pr on pr.linked_person_id = p.id
    where pr.id = auth.uid() and p.status = 'approved' and p.archived_at is null for update of p;
  if not found then raise exception 'NOT_LINKED'; end if;
  if char_length(v_name) not between 3 and 160 then raise exception 'Invalid name'; end if;
  if v_gender is not null and v_gender not in ('male', 'female') then raise exception 'Invalid gender'; end if;
  if p_birth_year is not null and p_birth_year not between 1900 and extract(year from now())::integer then raise exception 'Invalid birth year'; end if;
  if char_length(v_about) > 1000 then raise exception 'Description too long'; end if;

  if v_name is distinct from v_person.full_name then v_ask := v_ask || jsonb_build_object('full_name', v_name); end if;
  if v_gender is distinct from v_person.gender then v_ask := v_ask || jsonb_build_object('gender', coalesce(v_gender, '')); end if;

  if v_role in ('admin', 'super_admin', 'trusted_contributor') then
    update public.people p set full_name = v_name, gender = v_gender, birth_year = p_birth_year, description = v_about where p.id = v_person.id;
    return jsonb_build_object('pending', false);
  end if;

  if p_birth_year is distinct from v_person.birth_year or v_about is distinct from v_person.description then
    update public.people p set birth_year = p_birth_year, description = v_about where p.id = v_person.id;
  end if;
  -- One waiting request says what he wants now: it neither brings back a value he has just replaced nor keeps a name he took back.
  update public.content_edit_requests r set proposed_data = (r.proposed_data - array['full_name', 'gender', 'birth_year', 'description']) || v_ask
    where r.entity_type = 'people' and r.record_id = v_person.id and r.requested_by = auth.uid() and r.status = 'pending';
  if not found and v_ask <> '{}'::jsonb then
    insert into public.content_edit_requests (entity_type, record_id, proposed_data, requested_by) values ('people', v_person.id, v_ask, auth.uid());
  end if;
  delete from public.content_edit_requests r where r.entity_type = 'people' and r.record_id = v_person.id and r.requested_by = auth.uid() and r.status = 'pending' and r.proposed_data = '{}'::jsonb;
  return jsonb_build_object('pending', v_ask <> '{}'::jsonb);
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_relationship_change(p_relationship_id uuid, p_action text, p_relation_type text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_role text := private.active_role(auth.uid());
  v_relation public.person_relationships%rowtype;
  v_source_name text;
  v_target_name text;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_action not in ('edit', 'delete') then raise exception 'Invalid action'; end if;
  if p_action = 'edit' and p_relation_type not in ('parent', 'child', 'spouse', 'sibling', 'guardian', 'other') then
    raise exception 'Invalid relationship type';
  end if;

  select * into v_relation
  from public.person_relationships
  where id = p_relationship_id
  for update;

  if v_relation.id is null then raise exception 'Relationship not found'; end if;
  if coalesce(v_role, '') not in ('admin', 'super_admin') and v_relation.created_by <> v_user_id then
    raise exception 'Only the relationship owner or an administrator can change it';
  end if;

  -- A direct contributor changes a tie he added himself, unless someone else recorded the same two people.
  if coalesce(v_role, '') in ('admin', 'super_admin') or (
    v_role = 'trusted_contributor' and v_relation.created_by = v_user_id and v_relation.status = 'approved'
    and (private.owns_person_record(v_user_id, v_relation.source_person_id) or private.owns_person_record(v_user_id, v_relation.target_person_id))
    and not exists (
      select 1 from public.person_relationships r
      where r.created_by <> v_user_id and r.status in ('pending', 'approved')
        and ((r.source_person_id = v_relation.source_person_id and r.target_person_id = v_relation.target_person_id)
          or (r.source_person_id = v_relation.target_person_id and r.target_person_id = v_relation.source_person_id))
    )
  ) then
    if p_action = 'delete' then
      perform private.delete_logical_person_relationship(p_relationship_id);
    else
      update public.person_relationships
      set relation_type = p_relation_type,
          notes = nullif(trim(coalesce(p_notes, '')), '')
      where id = p_relationship_id;
    end if;
    return 'applied';
  end if;

  if v_relation.status = 'pending' then
    if p_action = 'delete' then
      perform private.delete_logical_person_relationship(p_relationship_id);
    else
      update public.person_relationships
      set relation_type = p_relation_type,
          notes = nullif(trim(coalesce(p_notes, '')), '')
      where id = p_relationship_id;
    end if;
    return 'applied';
  end if;

  if v_relation.status <> 'approved' then raise exception 'Rejected relationship cannot be changed'; end if;

  select s.full_name, t.full_name
  into v_source_name, v_target_name
  from public.people s, public.people t
  where s.id = v_relation.source_person_id
    and t.id = v_relation.target_person_id;

  insert into public.relationship_change_requests(
    relationship_id, source_person_id, target_person_id, source_name, target_name, original_relation_type,
    requested_by, action, proposed_relation_type, proposed_notes
  )
  values (
    p_relationship_id, v_relation.source_person_id, v_relation.target_person_id, v_source_name, v_target_name, v_relation.relation_type,
    v_user_id, p_action,
    case when p_action = 'edit' then p_relation_type else null end,
    case when p_action = 'edit' then nullif(trim(coalesce(p_notes, '')), '') else null end
  );

  return 'pending';
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_primary_family_change(p_person_id uuid, p_family_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_owner uuid;
  v_role text;
  v_linked boolean;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;

  select p.created_by into v_owner from public.people p where p.id = p_person_id;
  if v_owner is null then raise exception 'Person not found'; end if;
  if not exists (
    select 1 from public.person_family_memberships m
    where m.person_id=p_person_id and m.family_id=p_family_id and m.status='approved'
  ) then raise exception 'Selected family is not an approved membership'; end if;

  v_role := coalesce(private.active_role(auth.uid()), '');
  v_linked := exists (
    select 1 from public.profiles pr
    where pr.id=auth.uid()
      and pr.account_status='active'
      and pr.linked_person_id=p_person_id
  );

  if v_role in ('admin','super_admin') or v_linked or (v_role = 'trusted_contributor' and private.owns_person_record(auth.uid(), p_person_id)) then
    perform private.apply_primary_family(p_person_id, p_family_id);
    return 'approved';
  end if;

  if v_owner <> auth.uid() then
    raise exception 'Only the verified person, record owner, or an administrator can change the primary family';
  end if;

  if exists (
    select 1 from public.content_edit_requests e
    where e.entity_type='people' and e.record_id=p_person_id and e.requested_by=auth.uid() and e.status='pending'
  ) then raise exception 'There is already a pending edit request for this person'; end if;

  insert into public.content_edit_requests(entity_type,record_id,proposed_data,requested_by)
  values ('people', p_person_id, jsonb_build_object('family_id',p_family_id), auth.uid());
  return 'pending';
end;
$function$;

CREATE OR REPLACE FUNCTION public.link_person_to_family_context(p_person_id uuid, p_family_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role text := coalesce(private.active_role(auth.uid()), '');
  v_direct boolean := v_role in ('admin', 'super_admin') or (v_role = 'trusted_contributor' and private.owns_person_record(auth.uid(), p_person_id));
  v_status text := case when v_direct then 'approved' else 'pending' end;
  v_make_primary boolean := false;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists (select 1 from public.people p where p.id=p_person_id and p.status='approved') then raise exception 'Person must be approved'; end if;
  if not exists (select 1 from public.families f where f.id=p_family_id and f.status='approved') then raise exception 'Family must be approved'; end if;
  if exists (select 1 from public.person_family_memberships m where m.person_id=p_person_id and m.family_id=p_family_id and m.status in ('pending','approved')) then return 'exists'; end if;
  if v_direct and not exists (select 1 from public.person_family_memberships m where m.person_id=p_person_id and m.is_primary=true and m.status='approved') then v_make_primary := true; end if;
  insert into public.person_family_memberships(person_id,family_id,membership_type,is_primary,status,created_by,approved_by,approved_at)
  values (p_person_id,p_family_id,'birth',v_make_primary,v_status,auth.uid(),case when v_direct then auth.uid() else null end,case when v_direct then now() else null end);
  if v_make_primary then update public.people set family_id=p_family_id,updated_at=now() where id=p_person_id; end if;
  return v_status;
end;
$function$;

CREATE OR REPLACE FUNCTION public.link_person_in_context(p_anchor_person_id uuid, p_existing_person_id uuid, p_relation_slot text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role text := coalesce(private.active_role(auth.uid()), '');
  v_direct boolean := v_role in ('admin', 'super_admin') or (v_role = 'trusted_contributor'
    and (private.owns_person_record(auth.uid(), p_anchor_person_id) or private.owns_person_record(auth.uid(), p_existing_person_id)));
  v_status text := case when v_direct then 'approved' else 'pending' end;
  v_expected_gender text; v_existing_gender text; v_relation_type text; v_reverse_type text;
  v_source uuid := p_existing_person_id; v_target uuid := p_anchor_person_id;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_anchor_person_id is null or p_existing_person_id is null or p_anchor_person_id = p_existing_person_id then raise exception 'Two different people are required'; end if;
  if not exists (select 1 from public.people p where p.id=p_anchor_person_id and p.status='approved') then raise exception 'Anchor person must be approved'; end if;
  select p.gender into v_existing_gender from public.people p where p.id=p_existing_person_id and p.status='approved';
  if not found then raise exception 'Existing person must be approved'; end if;
  case p_relation_slot
    when 'father' then v_expected_gender := 'male'; v_relation_type := 'parent'; v_reverse_type := 'child';
    when 'mother' then v_expected_gender := 'female'; v_relation_type := 'parent'; v_reverse_type := 'child';
    when 'husband' then v_expected_gender := 'male'; v_relation_type := 'spouse'; v_reverse_type := 'spouse';
    when 'wife' then v_expected_gender := 'female'; v_relation_type := 'spouse'; v_reverse_type := 'spouse';
    when 'son' then v_expected_gender := 'male'; v_relation_type := 'child'; v_reverse_type := 'parent';
    when 'daughter' then v_expected_gender := 'female'; v_relation_type := 'child'; v_reverse_type := 'parent';
    when 'brother' then v_expected_gender := 'male'; v_relation_type := 'sibling'; v_reverse_type := 'sibling';
    when 'sister' then v_expected_gender := 'female'; v_relation_type := 'sibling'; v_reverse_type := 'sibling';
    else raise exception 'Invalid relationship slot';
  end case;
  if v_existing_gender is not null and v_existing_gender <> v_expected_gender then raise exception 'Existing person gender does not match the selected relationship slot'; end if;
  if exists (select 1 from public.person_relationships r where r.status in ('pending','approved') and ((r.source_person_id=v_source and r.target_person_id=v_target and r.relation_type=v_relation_type) or (r.source_person_id=v_target and r.target_person_id=v_source and r.relation_type=v_reverse_type))) then return 'exists'; end if;
  insert into public.person_relationships(source_person_id,target_person_id,relation_type,status,created_by,approved_by,approved_at)
  values (v_source,v_target,v_relation_type,v_status,auth.uid(),case when v_direct then auth.uid() else null end,case when v_direct then now() else null end);
  return v_status;
end;
$function$;

notify pgrst, 'reload schema';

commit;
