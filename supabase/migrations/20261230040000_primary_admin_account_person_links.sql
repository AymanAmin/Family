-- Lets the primary administrator link an account to a person record without waiting for a request.
-- Same rules as review_account_link_request. account_link_requests keeps who linked whom, and when.
create or replace function public.list_account_person_links_v1(p_user_ids uuid[])
returns table(
  user_id uuid, person_id uuid, person_name text, person_gender text,
  suggested_person_id uuid, suggested_person_name text, suggested_person_gender text
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
#variable_conflict use_column
begin
  if not private.is_primary_admin(auth.uid()) then raise exception 'NOT_PRIMARY_ADMIN'; end if;
  return query
  with accounts as (
    select pr.id, pr.linked_person_id, replace(public.normalize_arabic_name(pr.display_name), ' ', '') as name_key,
      array_length(regexp_split_to_array(btrim(coalesce(pr.display_name, '')), '\s+'), 1) as words
    from public.profiles pr
    where pr.id = any(p_user_ids[1:100]) and pr.account_status = 'active'
  ), candidates as (
    select a.id as account_id, p.id, p.full_name, p.gender, count(*) over (partition by a.id) as matches
    from accounts a
    join public.people p on p.status = 'approved' and p.archived_at is null
      and (starts_with(replace(public.normalize_arabic_name(p.full_name), ' ', ''), a.name_key)
        or starts_with(a.name_key, replace(public.normalize_arabic_name(p.full_name), ' ', '')))
    where a.linked_person_id is null and a.words >= 3
      and array_length(regexp_split_to_array(btrim(p.full_name), '\s+'), 1) >= 3
      and not exists (select 1 from public.profiles x where x.linked_person_id = p.id and x.account_status = 'active')
  )
  select a.id, lp.id, lp.full_name, lp.gender, c.id, c.full_name, c.gender
  from accounts a
  left join public.people lp on lp.id = a.linked_person_id
  left join candidates c on c.account_id = a.id and c.matches = 1;
end;
$function$;

create or replace function public.set_account_person_link_v1(p_user_id uuid, p_person_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_admin uuid := auth.uid();
  v_current uuid;
  v_role text;
  v_new_role text;
begin
  if not private.is_primary_admin(v_admin) then raise exception 'NOT_PRIMARY_ADMIN'; end if;

  select pr.linked_person_id, pr.role into v_current, v_role
  from public.profiles pr where pr.id = p_user_id and pr.account_status = 'active' for update;
  if not found then raise exception 'ACCOUNT_NOT_FOUND'; end if;
  if v_current is not distinct from p_person_id then return; end if;

  if p_person_id is not null then
    perform 1 from public.people p where p.id = p_person_id and p.status = 'approved' and p.archived_at is null for update;
    if not found then raise exception 'PERSON_NOT_APPROVED'; end if;
    if exists (
      select 1 from public.profiles pr
      where pr.linked_person_id = p_person_id and pr.account_status = 'active' and pr.id <> p_user_id
    ) then raise exception 'PERSON_ALREADY_LINKED'; end if;
  end if;

  -- One active request per account: close the ones this decision replaces.
  update public.account_link_requests r
  set status = 'rejected', reviewed_by = v_admin, reviewed_at = now(), updated_at = now()
  where r.user_id = p_user_id and r.status in ('pending', 'approved')
    and (p_person_id is null or r.person_id <> p_person_id);

  if p_person_id is not null then
    update public.account_link_requests r
    set status = 'approved', reviewed_by = v_admin, reviewed_at = now(), updated_at = now()
    where r.user_id = p_user_id and r.person_id = p_person_id and r.status in ('pending', 'approved');
    if not found then
      insert into public.account_link_requests(user_id, person_id, note, status, reviewed_by, reviewed_at)
      values (p_user_id, p_person_id, 'ربط مباشر من المدير الأعلى', 'approved', v_admin, now());
    end if;
  end if;

  v_new_role := case
    when p_person_id is not null and v_role = 'member' then 'verified_member'
    when p_person_id is null and v_role = 'verified_member' then 'member'
    else v_role end;

  -- The profile trigger keeps the verified mark on both the old and the new person record.
  update public.profiles set linked_person_id = p_person_id, role = v_new_role, updated_at = now() where id = p_user_id;
  if v_new_role is distinct from v_role then perform private.sync_app_role(p_user_id, v_new_role); end if;
end;
$function$;

revoke all on function public.list_account_person_links_v1(uuid[]) from public, anon;
revoke all on function public.set_account_person_link_v1(uuid, uuid) from public, anon;
grant execute on function public.list_account_person_links_v1(uuid[]) to authenticated;
grant execute on function public.set_account_person_link_v1(uuid, uuid) to authenticated;
