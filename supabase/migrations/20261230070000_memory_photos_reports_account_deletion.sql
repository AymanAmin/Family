-- Optional pictures with a memory, reports about published content, and deleting one's own account.
-- The last two are also conditions of Google Play for an app where people sign up and publish.
--
-- Backup scope: photo_paths travels with public.events like audio_path (the files stay in Storage).
-- content_reports is a work queue that may hold a contact number, so it is deliberately left out of backups.

begin;

-- 1) Pictures with a memory -------------------------------------------------------------------------
-- jsonb rather than an array, so every backup format carries it as is.
alter table public.events add column photo_paths jsonb
  check (photo_paths is null or (event_type = 'memory'
    and photo_paths::text ~ '^\["[0-9a-f-]{36}/[0-9a-f-]{36}\.webp"(, "[0-9a-f-]{36}/[0-9a-f-]{36}\.webp"){0,2}\]$'));
create index events_photo_paths_idx on public.events using gin (photo_paths) where photo_paths is not null;

create function public.create_memory_v2(p_title text, p_text text, p_person_id uuid default null, p_place text default null, p_audio_path text default null, p_photo_paths jsonb default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_role text := coalesce(private.active_role(auth.uid()), '');
  v_direct boolean := v_role in ('admin', 'super_admin');
  v_text text := nullif(trim(coalesce(p_text, '')), '');
  v_photos jsonb := case when p_photo_paths in ('[]'::jsonb, 'null'::jsonb) then null else p_photo_paths end;
begin
  if auth.uid() is null or v_role = '' then raise exception 'Authentication required'; end if;
  if char_length(trim(coalesce(p_title, ''))) not between 3 and 160 then raise exception 'Title is required'; end if;
  if v_text is null and p_audio_path is null and v_photos is null then raise exception 'Text, recording or picture is required'; end if;
  if char_length(coalesce(v_text, '')) > 6000 then raise exception 'Text is too long'; end if;
  if p_audio_path is not null and split_part(p_audio_path, '/', 1) <> auth.uid()::text then raise exception 'Recording belongs to another account'; end if;
  if v_photos is not null then
    if jsonb_typeof(v_photos) <> 'array' then raise exception 'Invalid pictures'; end if;
    if exists (select 1 from jsonb_array_elements_text(v_photos) x(path) where split_part(x.path, '/', 1) is distinct from auth.uid()::text) then
      raise exception 'Picture belongs to another account';
    end if;
  end if;
  if p_person_id is not null and not exists (select 1 from public.people p where p.id = p_person_id and p.status = 'approved' and p.archived_at is null) then
    raise exception 'Person must be approved';
  end if;

  insert into public.events (event_type, title, description, location_name, audio_path, photo_paths, created_by, status, approved_by, approved_at)
  values ('memory', trim(p_title), v_text, nullif(left(trim(coalesce(p_place, '')), 120), ''), p_audio_path, v_photos, auth.uid(),
    case when v_direct then 'approved' else 'pending' end,
    case when v_direct then auth.uid() end, case when v_direct then now() end)
  returning id into v_id;
  if p_person_id is not null then
    insert into public.event_people (event_id, person_id, participant_role, created_by) values (v_id, p_person_id, 'mentioned', auth.uid());
  end if;
  return v_id;
end;
$$;
revoke all on function public.create_memory_v2(text, text, uuid, text, text, jsonb) from public, anon;
grant execute on function public.create_memory_v2(text, text, uuid, text, text, jsonb) to authenticated;

-- Private bucket, 60 KB a file: the app compresses every picture to 50 KB or less first.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memory-photos', 'memory-photos', false, 61440, array['image/webp', 'image/jpeg']);

create policy memory_photos_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'memory-photos'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active'));

create policy memory_photos_read_with_memory on storage.objects for select to anon, authenticated
  using (bucket_id = 'memory-photos' and exists (
    select 1 from public.events e where e.photo_paths ? storage.objects.name and split_part(storage.objects.name, '/', 1) = e.created_by::text));

-- People can find and remove their own files, which deleting an account needs.
create policy memory_files_select_own on storage.objects for select to authenticated
  using (bucket_id in ('memory-audio', 'memory-photos') and split_part(name, '/', 1) = (select auth.uid())::text);
create policy memory_files_delete_own on storage.objects for delete to authenticated
  using (bucket_id in ('memory-audio', 'memory-photos') and split_part(name, '/', 1) = (select auth.uid())::text);

-- 2) Reports ----------------------------------------------------------------------------------------
create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('event', 'person', 'general')),
  record_id uuid,
  reason text not null check (reason in ('wrong', 'private', 'offensive', 'remove', 'question', 'other')),
  note text check (char_length(note) <= 1000),
  contact text check (char_length(contact) <= 120),
  visitor_key uuid not null,
  user_id uuid references auth.users (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'done')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'general') = (record_id is null))
);
create unique index content_reports_one_pending on public.content_reports (visitor_key, record_id) where status = 'pending' and record_id is not null;
create index content_reports_pending_idx on public.content_reports (created_at) where status = 'pending';
create index content_reports_user_id_idx on public.content_reports (user_id);
create index content_reports_reviewed_by_idx on public.content_reports (reviewed_by);
alter table public.content_reports enable row level security;
revoke all on table public.content_reports from public, anon, authenticated;

-- Open to visitors: someone who finds their own name here may have no account.
create function public.submit_content_report_v1(p_kind text, p_record_id uuid, p_reason text, p_note text, p_contact text, p_visitor_key uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if p_visitor_key is null then raise exception 'Visitor key is required'; end if;
  if p_kind = 'event' and not exists (select 1 from public.events e where e.id = p_record_id and e.status = 'approved') then raise exception 'Record not found'; end if;
  if p_kind = 'person' and not exists (select 1 from public.people p where p.id = p_record_id and p.status = 'approved' and p.archived_at is null) then raise exception 'Record not found'; end if;
  if p_kind = 'general' and v_note is null then raise exception 'Note is required'; end if;
  if (select count(*) from public.content_reports r where r.visitor_key = p_visitor_key and r.created_at > now() - interval '1 day') >= 10
    or (select count(*) from public.content_reports r where r.status = 'pending') >= 500 then raise exception 'TOO_MANY_REPORTS'; end if;
  insert into public.content_reports (kind, record_id, reason, note, contact, visitor_key, user_id)
  values (p_kind, p_record_id, p_reason, v_note, nullif(trim(coalesce(p_contact, '')), ''), p_visitor_key, auth.uid())
  on conflict (visitor_key, record_id) where status = 'pending' and record_id is not null
    do update set reason = excluded.reason, note = excluded.note, contact = excluded.contact;
end;
$$;
revoke all on function public.submit_content_report_v1(text, uuid, text, text, text, uuid) from public;
grant execute on function public.submit_content_report_v1(text, uuid, text, text, text, uuid) to anon, authenticated;

create function public.list_content_reports_v1(p_limit integer default 20)
returns table (id uuid, kind text, record_id uuid, record_title text, event_type text, reason text, note text, contact text, reporter_name text, created_at timestamptz, total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if coalesce(private.active_role(auth.uid()), '') not in ('admin', 'super_admin') then raise exception 'Not authorized'; end if;
  return query
  select r.id, r.kind, r.record_id, coalesce(e.title, p.full_name), e.event_type, r.reason, r.note, r.contact, nullif(pr.display_name, ''), r.created_at, count(*) over ()
  from public.content_reports r
  left join public.events e on r.kind = 'event' and e.id = r.record_id
  left join public.people p on r.kind = 'person' and p.id = r.record_id
  left join public.profiles pr on pr.id = r.user_id
  where r.status = 'pending'
  order by r.created_at
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;
revoke all on function public.list_content_reports_v1(integer) from public, anon;
grant execute on function public.list_content_reports_v1(integer) to authenticated;

-- Closing a report forgets how to reach the person. p_hide also takes the news or memory off the site.
create function public.close_content_report_v1(p_report_id uuid, p_hide boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.content_reports%rowtype;
begin
  if coalesce(private.active_role(auth.uid()), '') not in ('admin', 'super_admin') then raise exception 'Not authorized'; end if;
  select * into v_report from public.content_reports r where r.id = p_report_id and r.status = 'pending' for update;
  if v_report.id is null then raise exception 'Report not found or already closed'; end if;
  if p_hide then
    if v_report.kind <> 'event' then raise exception 'Only news and memories can be hidden here'; end if;
    update public.events e set status = 'rejected', approved_by = auth.uid(), approved_at = null where e.id = v_report.record_id and e.status = 'approved';
  end if;
  update public.content_reports r set status = 'done', contact = null, reviewed_by = auth.uid(), reviewed_at = now()
  where r.id = p_report_id or (p_hide and r.record_id = v_report.record_id and r.status = 'pending');
end;
$$;
revoke all on function public.close_content_report_v1(uuid, boolean) from public, anon;
grant execute on function public.close_content_report_v1(uuid, boolean) to authenticated;

-- 3) Deleting one's own account ---------------------------------------------------------------------
-- Goes: the account, email, name, link to a person, devices, requests, memories and unpublished news.
-- Stays: people, families, relationships and published news, which belong to the village's record; they move to the
-- primary administrator, so nothing points to the person who left. The app removes the Storage files first.
create function public.delete_my_account_v1()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_keeper uuid;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select p.id into v_keeper from public.profiles p where p.is_primary_admin limit 1;
  if v_keeper is null or v_keeper = v_user then raise exception 'PRIMARY_ADMIN_CANNOT_LEAVE'; end if;

  delete from public.events e where e.created_by = v_user and (e.event_type = 'memory' or e.status <> 'approved');
  update public.events set created_by = v_keeper where created_by = v_user;
  update public.event_people set created_by = v_keeper where created_by = v_user;
  update public.people set created_by = v_keeper where created_by = v_user;
  update public.families set created_by = v_keeper where created_by = v_user;
  update public.person_relationships set created_by = v_keeper where created_by = v_user;
  update public.person_family_memberships set created_by = v_keeper where created_by = v_user;
  update public.family_units set created_by = v_keeper where created_by = v_user;
  update public.lineages set created_by = v_keeper where created_by = v_user;
  update public.lineage_branches set created_by = v_keeper where created_by = v_user;
  update public.family_moderator_assignments set assigned_by = v_keeper where assigned_by = v_user;
  update public.moderator_scope_assignments set assigned_by = v_keeper where assigned_by = v_user;
  -- Unlinking first lets the existing trigger take the verified mark off the person.
  update public.profiles set linked_person_id = null where id = v_user and linked_person_id is not null;
  delete from auth.users where id = v_user;
end;
$$;
revoke all on function public.delete_my_account_v1() from public, anon;
grant execute on function public.delete_my_account_v1() to authenticated;

notify pgrst, 'reload schema';

commit;
