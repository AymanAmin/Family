-- Memories, photo suggestions from members, reactions under the news, and small corrections to a relative's record.
--
-- Backup scope: memories are rows of public.events, so backup and restore already carry them (the new
-- audio_path column travels with the row; like person photos, the sound files themselves stay in Storage).
-- person_photo_requests (waiting for review) and event_reactions (a counter) are deliberately left out.

begin;

-- 1) Memories ---------------------------------------------------------------------------------------
alter table public.events drop constraint events_event_type_check;
alter table public.events add constraint events_event_type_check
  check (event_type in ('death', 'wedding', 'birth', 'naming', 'graduation', 'general', 'other', 'memory'));
alter table public.events add column audio_path text
  check (audio_path is null or (event_type = 'memory' and audio_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webm|m4a|ogg)$'));
create index events_audio_path_idx on public.events (audio_path) where audio_path is not null;

-- Same approval path as news: members' memories wait for review, administrators' are published.
create function public.create_memory_v1(p_title text, p_text text, p_person_id uuid default null, p_place text default null, p_audio_path text default null)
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
begin
  if auth.uid() is null or v_role = '' then raise exception 'Authentication required'; end if;
  if char_length(trim(coalesce(p_title, ''))) not between 3 and 160 then raise exception 'Title is required'; end if;
  if v_text is null and p_audio_path is null then raise exception 'Text or recording is required'; end if;
  if char_length(coalesce(v_text, '')) > 6000 then raise exception 'Text is too long'; end if;
  if p_audio_path is not null and split_part(p_audio_path, '/', 1) <> auth.uid()::text then raise exception 'Recording belongs to another account'; end if;
  if p_person_id is not null and not exists (select 1 from public.people p where p.id = p_person_id and p.status = 'approved' and p.archived_at is null) then
    raise exception 'Person must be approved';
  end if;

  insert into public.events (event_type, title, description, location_name, audio_path, created_by, status, approved_by, approved_at)
  values ('memory', trim(p_title), v_text, nullif(left(trim(coalesce(p_place, '')), 120), ''), p_audio_path, auth.uid(),
    case when v_direct then 'approved' else 'pending' end,
    case when v_direct then auth.uid() end, case when v_direct then now() end)
  returning id into v_id;
  if p_person_id is not null then
    insert into public.event_people (event_id, person_id, participant_role, created_by) values (v_id, p_person_id, 'mentioned', auth.uid());
  end if;
  return v_id;
end;
$$;
revoke all on function public.create_memory_v1(text, text, uuid, text, text) from public, anon;
grant execute on function public.create_memory_v1(text, text, uuid, text, text) to authenticated;

-- Private bucket: a recording can be heard only by whoever can read its memory.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memory-audio', 'memory-audio', false, 2097152, array['audio/webm', 'audio/mp4', 'audio/ogg']);

create policy memory_audio_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'memory-audio'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webm|m4a|ogg)$'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active'));

-- The rules of public.events apply inside this check: approved for everyone, pending for its author and administrators.
create policy memory_audio_read_with_memory on storage.objects for select to anon, authenticated
  using (bucket_id = 'memory-audio' and exists (
    select 1 from public.events e where e.audio_path = storage.objects.name and split_part(storage.objects.name, '/', 1) = e.created_by::text));

-- 2) Photos suggested by members ----------------------------------------------------------------------
create table public.person_photo_requests (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people (id) on delete cascade,
  -- The compressed picture itself (50 KB at most), kept out of public Storage until approved and cleared after review.
  image_data text check (char_length(image_data) <= 72000 and image_data ~ '^data:image/(webp|jpeg);base64,[A-Za-z0-9+/=]+$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by uuid not null references auth.users (id) on delete cascade,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index person_photo_requests_one_pending on public.person_photo_requests (person_id, requested_by) where status = 'pending';
create index person_photo_requests_pending_idx on public.person_photo_requests (created_at) where status = 'pending';
create index person_photo_requests_requested_by_idx on public.person_photo_requests (requested_by);
create index person_photo_requests_reviewed_by_idx on public.person_photo_requests (reviewed_by);
alter table public.person_photo_requests enable row level security;
revoke all on table public.person_photo_requests from public, anon, authenticated;

create function public.submit_person_photo_v1(p_person_id uuid, p_image_data text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or private.active_role(auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not exists (select 1 from public.people p where p.id = p_person_id and p.status = 'approved' and p.archived_at is null) then raise exception 'Person must be approved'; end if;
  if p_image_data is null then raise exception 'Picture is required'; end if;
  if (select count(*) from public.person_photo_requests r where r.requested_by = auth.uid() and r.status = 'pending') >= 20
    and not exists (select 1 from public.person_photo_requests r where r.requested_by = auth.uid() and r.person_id = p_person_id and r.status = 'pending') then
    raise exception 'TOO_MANY_PENDING';
  end if;
  insert into public.person_photo_requests (person_id, image_data, requested_by) values (p_person_id, p_image_data, auth.uid())
  on conflict (person_id, requested_by) where status = 'pending' do update set image_data = excluded.image_data, created_at = now();
end;
$$;
revoke all on function public.submit_person_photo_v1(uuid, text) from public, anon;
grant execute on function public.submit_person_photo_v1(uuid, text) to authenticated;

create function public.list_person_photo_requests_v1(p_limit integer default 12)
returns table (id uuid, person_id uuid, person_name text, current_photo text, image_data text, requester_name text, created_at timestamptz, total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if coalesce(private.active_role(auth.uid()), '') not in ('admin', 'super_admin') then raise exception 'Not authorized'; end if;
  return query
  select r.id, r.person_id, p.full_name, p.photo_url, r.image_data, coalesce(nullif(pr.display_name, ''), 'مستخدم'), r.created_at, count(*) over ()
  from public.person_photo_requests r
  join public.people p on p.id = r.person_id
  left join public.profiles pr on pr.id = r.requested_by
  where r.status = 'pending'
  order by r.created_at
  limit least(greatest(coalesce(p_limit, 12), 1), 30);
end;
$$;
revoke all on function public.list_person_photo_requests_v1(integer) from public, anon;
grant execute on function public.list_person_photo_requests_v1(integer) to authenticated;

-- The administrator's app publishes the picture with set_person_photo_url first, then records the decision here.
create function public.review_person_photo_v1(p_request_id uuid, p_approved boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(private.active_role(auth.uid()), '') not in ('admin', 'super_admin') then raise exception 'Not authorized'; end if;
  update public.person_photo_requests
  set status = case when p_approved then 'approved' else 'rejected' end, image_data = null, reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_request_id and status = 'pending';
  if not found then raise exception 'Request not found or already reviewed'; end if;
end;
$$;
revoke all on function public.review_person_photo_v1(uuid, boolean) from public, anon;
grant execute on function public.review_person_photo_v1(uuid, boolean) to authenticated;

-- 3) Two facts a member may suggest for any relative. They fill a gap; they never replace a recorded value. --------
create function public.suggest_person_fact_v1(p_person_id uuid, p_deceased boolean default false, p_birth_year integer default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(private.active_role(auth.uid()), '');
  v_person public.people%rowtype;
  v_data jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or v_role = '' then raise exception 'Authentication required'; end if;
  select * into v_person from public.people p where p.id = p_person_id and p.status = 'approved' and p.archived_at is null;
  if v_person.id is null then raise exception 'Person must be approved'; end if;
  if coalesce(p_deceased, false) and not v_person.is_deceased then v_data := v_data || jsonb_build_object('is_deceased', true); end if;
  if p_birth_year is not null then
    if p_birth_year not between 1800 and extract(year from now())::integer then raise exception 'Invalid birth year'; end if;
    if v_person.birth_year is null then v_data := v_data || jsonb_build_object('birth_year', p_birth_year); end if;
  end if;
  if v_data = '{}'::jsonb then return 'exists'; end if;
  if v_role in ('admin', 'super_admin') then
    perform public.request_content_edit('people', p_person_id, v_data);
    return 'approved';
  end if;
  if exists (select 1 from public.content_edit_requests e where e.entity_type = 'people' and e.record_id = p_person_id and e.requested_by = auth.uid() and e.status = 'pending' and e.proposed_data = v_data) then return 'exists'; end if;
  insert into public.content_edit_requests (entity_type, record_id, proposed_data, requested_by) values ('people', p_person_id, v_data, auth.uid());
  return 'pending';
end;
$$;
revoke all on function public.suggest_person_fact_v1(uuid, boolean, integer) from public, anon;
grant execute on function public.suggest_person_fact_v1(uuid, boolean, integer) to authenticated;

-- 4) Congratulations and condolences ------------------------------------------------------------------
-- No foreign key on purpose: restoring a backup rewrites public.events and must not wipe the counts.
create table public.event_reactions (
  event_id uuid not null,
  visitor_key uuid not null,
  created_at timestamptz not null default now(),
  primary key (event_id, visitor_key)
);
alter table public.event_reactions enable row level security;
revoke all on table public.event_reactions from public, anon, authenticated;

create function public.react_to_event_v1(p_event_id uuid, p_visitor_key uuid, p_on boolean default true)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_visitor_key is null or not exists (select 1 from public.events e where e.id = p_event_id and e.status = 'approved') then raise exception 'Event not found'; end if;
  if p_on then
    insert into public.event_reactions (event_id, visitor_key) values (p_event_id, p_visitor_key) on conflict do nothing;
  else
    delete from public.event_reactions r where r.event_id = p_event_id and r.visitor_key = p_visitor_key;
  end if;
  return (select count(*) from public.event_reactions r where r.event_id = p_event_id);
end;
$$;
revoke all on function public.react_to_event_v1(uuid, uuid, boolean) from public;
grant execute on function public.react_to_event_v1(uuid, uuid, boolean) to anon, authenticated;

create function public.list_event_reactions_v1(p_event_ids uuid[])
returns table (event_id uuid, reactions bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select r.event_id, count(*) from public.event_reactions r where r.event_id = any (p_event_ids[1:60]) group by r.event_id;
$$;
revoke all on function public.list_event_reactions_v1(uuid[]) from public;
grant execute on function public.list_event_reactions_v1(uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
