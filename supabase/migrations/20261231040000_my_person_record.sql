-- A member whose account is linked to a person keeps that record up to date from «حسابي».
--
-- Birth year and the few lines about oneself are saved at once. The name and gender hold the family tree together, so for a
-- member they wait for an administrator, as a normal edit request. Life status is not here: nobody reports it for himself.
--
-- Backup scope: no new tables or columns. people and content_edit_requests are already in the backup.

begin;

create function public.update_my_person_v1(p_full_name text, p_gender text, p_birth_year integer, p_description text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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

  if v_role in ('admin', 'super_admin') then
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
$$;
revoke all on function public.update_my_person_v1(text, text, integer, text) from public, anon;
grant execute on function public.update_my_person_v1(text, text, integer, text) to authenticated;

notify pgrst, 'reload schema';

commit;
