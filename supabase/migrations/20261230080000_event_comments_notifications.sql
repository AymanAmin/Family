-- Comments under the news, and notifications inside the app for the people a piece of news is about.
--
-- Backup scope: event_comments joins the full backup and restore. user_notifications is a short-lived inbox and stays out.
-- Restore is also taught to accept files made before comments existed, and files that mention accounts deleted since.

begin;

-- 1) Comments ----------------------------------------------------------------------------------------
create table public.event_comments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 600),
  created_at timestamptz not null default now()
);
create index event_comments_event_idx on public.event_comments (event_id, created_at desc);
create index event_comments_user_idx on public.event_comments (user_id, created_at desc);
alter table public.event_comments enable row level security;
revoke all on table public.event_comments from public, anon, authenticated;

-- The person's name in the record when the account is linked, otherwise the account's own name. Never an email.
create function private.account_name(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.full_name from public.profiles pr join public.people p on p.id = pr.linked_person_id and p.status = 'approved' and p.archived_at is null where pr.id = p_user_id),
    (select nullif(trim(pr.display_name), '') from public.profiles pr where pr.id = p_user_id and position('@' in pr.display_name) = 0),
    'عضو');
$$;
revoke all on function private.account_name(uuid) from public, anon, authenticated;

create function public.list_event_comments_v1(p_event_id uuid, p_before timestamptz default null, p_limit integer default 30)
returns table (id uuid, body text, author_name text, author_person_id uuid, author_photo text, author_gender text, created_at timestamptz, is_mine boolean, total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.body, private.account_name(c.user_id), p.id, p.photo_url, p.gender, c.created_at, coalesce(c.user_id = auth.uid(), false),
    (select count(*) from public.event_comments a where a.event_id = p_event_id)
  from public.event_comments c
  join public.events e on e.id = c.event_id and e.status = 'approved'
  left join public.profiles pr on pr.id = c.user_id
  left join public.people p on p.id = pr.linked_person_id and p.status = 'approved' and p.archived_at is null
  where c.event_id = p_event_id and (p_before is null or c.created_at < p_before)
  order by c.created_at desc, c.id
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;
revoke all on function public.list_event_comments_v1(uuid, timestamptz, integer) from public;
grant execute on function public.list_event_comments_v1(uuid, timestamptz, integer) to anon, authenticated;

create function public.count_event_comments_v1(p_event_ids uuid[])
returns table (event_id uuid, comments bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.event_id, count(*) from public.event_comments c join public.events e on e.id = c.event_id and e.status = 'approved'
  where c.event_id = any (p_event_ids[1:60]) group by c.event_id;
$$;
revoke all on function public.count_event_comments_v1(uuid[]) from public;
grant execute on function public.count_event_comments_v1(uuid[]) to anon, authenticated;

create function public.add_event_comment_v1(p_event_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_body text := trim(regexp_replace(coalesce(p_body, ''), E'\n{3,}', E'\n\n', 'g'));
begin
  if auth.uid() is null or private.active_role(auth.uid()) is null then raise exception 'Authentication required'; end if;
  if char_length(v_body) not between 1 and 600 then raise exception 'Comment length'; end if;
  if not exists (select 1 from public.events e where e.id = p_event_id and e.status = 'approved') then raise exception 'Event not found'; end if;
  if (select count(*) from public.event_comments c where c.user_id = auth.uid() and c.created_at > now() - interval '1 hour') >= 30 then raise exception 'TOO_MANY_COMMENTS'; end if;
  if exists (select 1 from public.event_comments c where c.user_id = auth.uid() and c.event_id = p_event_id and c.body = v_body and c.created_at > now() - interval '2 minutes') then raise exception 'SAME_COMMENT'; end if;
  insert into public.event_comments (event_id, user_id, body) values (p_event_id, auth.uid(), v_body) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.add_event_comment_v1(uuid, text) from public, anon;
grant execute on function public.add_event_comment_v1(uuid, text) to authenticated;

create function public.remove_event_comment_v1(p_comment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  delete from public.event_comments c where c.id = p_comment_id
    and (c.user_id = auth.uid() or coalesce(private.active_role(auth.uid()), '') in ('admin', 'super_admin'));
  if not found then raise exception 'Comment not found'; end if;
end;
$$;
revoke all on function public.remove_event_comment_v1(uuid) from public, anon;
grant execute on function public.remove_event_comment_v1(uuid) to authenticated;

-- 2) Notifications inside the app ----------------------------------------------------------------------
create table public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null default 'comment' check (kind in ('comment')),
  event_id uuid not null references public.events (id) on delete cascade,
  comment_id uuid not null references public.event_comments (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, comment_id)
);
create index user_notifications_inbox_idx on public.user_notifications (user_id, created_at desc);
create index user_notifications_event_idx on public.user_notifications (event_id);
create index user_notifications_comment_idx on public.user_notifications (comment_id);
alter table public.user_notifications enable row level security;
revoke all on table public.user_notifications from public, anon, authenticated;

-- Told: accounts linked to the people in the news, and whoever published it. Never the writer of the comment.
create function private.notify_event_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_users uuid[];
  v_key text;
  v_event public.events%rowtype;
begin
  select * into v_event from public.events e where e.id = new.event_id;
  select array_agg(distinct pr.id) into v_users
  from public.profiles pr
  where pr.account_status = 'active' and pr.id <> new.user_id
    and (pr.id = v_event.created_by or exists (select 1 from public.event_people ep where ep.event_id = new.event_id and ep.person_id = pr.linked_person_id));
  if v_users is null then return new; end if;

  insert into public.user_notifications (user_id, event_id, comment_id)
  select u, new.event_id, new.id from unnest(v_users) u on conflict do nothing;
  delete from public.user_notifications n where n.user_id = any (v_users) and n.created_at < now() - interval '90 days';

  -- The phone notification is extra: a failure here never blocks the comment.
  begin
    select c.internal_webhook_key into v_key from private.web_push_config c where c.id = 1;
    if coalesce(v_key, '') <> '' then
      perform net.http_post(
        url := 'https://rtmdaalabudycimnnena.supabase.co/functions/v1/push-event-comment',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-internal-key', v_key),
        body := jsonb_build_object('users', to_jsonb(v_users), 'eventId', new.event_id, 'eventTitle', v_event.title,
          'author', private.account_name(new.user_id), 'text', left(new.body, 140)),
        timeout_milliseconds := 5000);
    end if;
  exception when others then
    raise warning 'Unable to enqueue comment push for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function private.notify_event_comment() from public, anon, authenticated;
create trigger event_comments_notify after insert on public.event_comments for each row execute function private.notify_event_comment();

create function public.list_my_notifications_v1(p_limit integer default 30)
returns table (id uuid, event_id uuid, event_title text, event_type text, actor_name text, actor_photo text, actor_gender text, body text, is_read boolean, created_at timestamptz, unread bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.event_id, e.title, e.event_type, private.account_name(c.user_id), p.photo_url, p.gender, left(c.body, 140), n.read_at is not null, n.created_at,
    (select count(*) from public.user_notifications a join public.events ae on ae.id = a.event_id and ae.status = 'approved' where a.user_id = auth.uid() and a.read_at is null)
  from public.user_notifications n
  join public.events e on e.id = n.event_id and e.status = 'approved'
  join public.event_comments c on c.id = n.comment_id
  left join public.profiles pr on pr.id = c.user_id
  left join public.people p on p.id = pr.linked_person_id and p.status = 'approved' and p.archived_at is null
  where n.user_id = auth.uid()
  order by n.created_at desc, n.id
  limit least(greatest(coalesce(p_limit, 30), 1), 60);
$$;
revoke all on function public.list_my_notifications_v1(integer) from public, anon;
grant execute on function public.list_my_notifications_v1(integer) to authenticated;

-- One piece of news when it is opened, or everything when no news is named.
create function public.read_my_notifications_v1(p_event_id uuid default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.user_notifications n set read_at = now()
  where n.user_id = auth.uid() and n.read_at is null and (p_event_id is null or n.event_id = p_event_id);
$$;
revoke all on function public.read_my_notifications_v1(uuid) from public, anon;
grant execute on function public.read_my_notifications_v1(uuid) to authenticated;

-- 3) Reports can be about a comment --------------------------------------------------------------------
alter table public.content_reports drop constraint content_reports_kind_check;
alter table public.content_reports add constraint content_reports_kind_check check (kind in ('event', 'person', 'comment', 'general'));

create or replace function public.submit_content_report_v1(p_kind text, p_record_id uuid, p_reason text, p_note text, p_contact text, p_visitor_key uuid)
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
  if p_kind = 'comment' and not exists (select 1 from public.event_comments c join public.events e on e.id = c.event_id and e.status = 'approved' where c.id = p_record_id) then raise exception 'Record not found'; end if;
  if p_kind = 'general' and v_note is null then raise exception 'Note is required'; end if;
  if (select count(*) from public.content_reports r where r.visitor_key = p_visitor_key and r.created_at > now() - interval '1 day') >= 10
    or (select count(*) from public.content_reports r where r.status = 'pending') >= 500 then raise exception 'TOO_MANY_REPORTS'; end if;
  insert into public.content_reports (kind, record_id, reason, note, contact, visitor_key, user_id)
  values (p_kind, p_record_id, p_reason, v_note, nullif(trim(coalesce(p_contact, '')), ''), p_visitor_key, auth.uid())
  on conflict (visitor_key, record_id) where status = 'pending' and record_id is not null
    do update set reason = excluded.reason, note = excluded.note, contact = excluded.contact;
end;
$$;

-- Same columns as before: a comment shows its own text as the title.
create or replace function public.list_content_reports_v1(p_limit integer default 20)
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
  select r.id, r.kind, r.record_id, coalesce(e.title, p.full_name, private.account_name(c.user_id) || ': ' || c.body), e.event_type, r.reason, r.note, r.contact, nullif(pr.display_name, ''), r.created_at, count(*) over ()
  from public.content_reports r
  left join public.events e on r.kind = 'event' and e.id = r.record_id
  left join public.people p on r.kind = 'person' and p.id = r.record_id
  left join public.event_comments c on r.kind = 'comment' and c.id = r.record_id
  left join public.profiles pr on pr.id = r.user_id
  where r.status = 'pending'
  order by r.created_at
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

create or replace function public.close_content_report_v1(p_report_id uuid, p_hide boolean default false)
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
    if v_report.kind = 'event' then
      update public.events e set status = 'rejected', approved_by = auth.uid(), approved_at = null where e.id = v_report.record_id and e.status = 'approved';
    elsif v_report.kind = 'comment' then
      delete from public.event_comments c where c.id = v_report.record_id;
    else raise exception 'Only news, memories and comments can be hidden here'; end if;
  end if;
  update public.content_reports r set status = 'done', contact = null, reviewed_by = auth.uid(), reviewed_at = now()
  where r.id = p_report_id or (p_hide and r.record_id = v_report.record_id and r.status = 'pending');
end;
$$;

-- 4) Restore --------------------------------------------------------------------------------------------
-- A file may name accounts that were deleted after it was made. Their own rows are left out, and what they added to the
-- record goes to the administrator who restores, exactly as deleting the account did.
create function private.backup_rows_v1(p_rows jsonb, p_actor uuid, p_owner_column text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x.r || coalesce((
      select jsonb_object_agg(k, case when k in ('created_by', 'assigned_by') then to_jsonb(p_actor) else 'null'::jsonb end)
      from unnest(array['created_by', 'assigned_by', 'approved_by', 'archived_by', 'reviewed_by', 'user_id']) k
      where x.r ->> k is not null and not exists (select 1 from auth.users u where u.id::text = x.r ->> k)
    ), '{}'::jsonb) order by x.n), '[]'::jsonb)
  from jsonb_array_elements(p_rows) with ordinality x(r, n)
  where p_owner_column is null or exists (select 1 from auth.users u where u.id::text = x.r ->> p_owner_column);
$$;
revoke all on function private.backup_rows_v1(jsonb, uuid, text) from public, anon, authenticated;

create or replace function public.admin_restore_family_backup(p_snapshot jsonb, p_actor uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_tables jsonb := p_snapshot -> 'tables';
  v_counts jsonb := p_snapshot -> 'row_counts';
  v_required_tables text[] := array[
    'families','people','person_relationships','person_family_memberships','family_units','lineages','lineage_branches','person_scope_affiliations','events','event_people','account_link_requests','content_edit_requests','relationship_change_requests','family_moderator_assignments','moderator_scope_assignments','profiles','push_subscriptions','platform_stats','site_visitors'
  ];
  v_table text;
  v_actual_total bigint := 0;
  v_expected_total bigint;
  v_expected_table_count bigint;
  v_has_comments boolean := coalesce(v_tables ? 'event_comments', false);
begin
  if p_actor is null or not exists (
    select 1 from public.profiles
    where id = p_actor
      and is_primary_admin = true
      and role = 'super_admin'
      and account_status = 'active'
  ) then
    raise exception 'Primary administrator permission is required.' using errcode = '42501';
  end if;

  if coalesce((p_snapshot ->> 'backup_version')::int, 0) <> 1 then
    raise exception 'Unsupported backup version.';
  end if;

  if p_snapshot ->> 'project_ref' <> 'rtmdaalabudycimnnena' then
    raise exception 'Backup belongs to a different Supabase project.';
  end if;

  if p_snapshot ->> 'scope' <> 'public_application_data' or jsonb_typeof(v_tables) <> 'object' then
    raise exception 'Invalid Family backup snapshot.';
  end if;

  -- Files made before comments existed stay valid.
  if v_has_comments then v_required_tables := v_required_tables || 'event_comments'::text; end if;

  if (select count(*) from jsonb_object_keys(v_tables)) <> array_length(v_required_tables, 1) then
    raise exception 'Backup table set does not match this application version.';
  end if;

  foreach v_table in array v_required_tables loop
    if jsonb_typeof(v_tables -> v_table) <> 'array' then
      raise exception 'Missing or invalid backup table: %', v_table;
    end if;

    v_actual_total := v_actual_total + jsonb_array_length(v_tables -> v_table);

    if jsonb_typeof(v_counts) = 'object' and v_counts ? v_table then
      v_expected_table_count := nullif(v_counts ->> v_table, '')::bigint;
      if v_expected_table_count is distinct from jsonb_array_length(v_tables -> v_table) then
        raise exception 'Backup row count validation failed for table: %', v_table;
      end if;
    end if;
  end loop;

  v_expected_total := nullif(p_snapshot ->> 'total_rows', '')::bigint;
  if v_expected_total is not null and v_expected_total <> v_actual_total then
    raise exception 'Backup total row count validation failed.';
  end if;

  if not exists (
    select 1
    from jsonb_array_elements(v_tables -> 'profiles') as p
    where p ->> 'id' = p_actor::text
      and coalesce((p ->> 'is_primary_admin')::boolean, false) = true
      and p ->> 'role' = 'super_admin'
      and p ->> 'account_status' = 'active'
  ) then
    raise exception 'Backup would remove the current primary administrator.';
  end if;

  -- An older file knows nothing about comments, so today's are carried over instead of being wiped with the events.
  if not v_has_comments then
    v_tables := v_tables || jsonb_build_object('event_comments', coalesce((select jsonb_agg(to_jsonb(c)) from public.event_comments c), '[]'::jsonb));
    v_required_tables := v_required_tables || 'event_comments'::text;
  end if;

  foreach v_table in array v_required_tables loop
    execute format('alter table public.%I disable trigger user', v_table);
  end loop;

  delete from public.event_comments;
  delete from public.event_people;
  delete from public.account_link_requests;
  delete from public.content_edit_requests;
  delete from public.relationship_change_requests;
  delete from public.family_moderator_assignments;
  delete from public.moderator_scope_assignments;
  delete from public.person_scope_affiliations;
  delete from public.lineage_branches;
  delete from public.lineages;
  delete from public.family_units;
  delete from public.person_family_memberships;
  delete from public.person_relationships;
  delete from public.events;
  delete from public.push_subscriptions;
  delete from public.profiles;
  delete from public.people;
  delete from public.families;
  delete from public.platform_stats;
  delete from public.site_visitors;

  insert into public.families select * from jsonb_populate_recordset(null::public.families, private.backup_rows_v1(v_tables -> 'families', p_actor, null));
  insert into public.people select * from jsonb_populate_recordset(null::public.people, private.backup_rows_v1(v_tables -> 'people', p_actor, null));
  insert into public.person_relationships select * from jsonb_populate_recordset(null::public.person_relationships, private.backup_rows_v1(v_tables -> 'person_relationships', p_actor, null));
  insert into public.person_family_memberships select * from jsonb_populate_recordset(null::public.person_family_memberships, private.backup_rows_v1(v_tables -> 'person_family_memberships', p_actor, null));
  insert into public.family_units select * from jsonb_populate_recordset(null::public.family_units, private.backup_rows_v1(v_tables -> 'family_units', p_actor, null));
  insert into public.lineages select * from jsonb_populate_recordset(null::public.lineages, private.backup_rows_v1(v_tables -> 'lineages', p_actor, null));
  insert into public.lineage_branches select * from jsonb_populate_recordset(null::public.lineage_branches, private.backup_rows_v1(v_tables -> 'lineage_branches', p_actor, null));
  insert into public.person_scope_affiliations select * from jsonb_populate_recordset(null::public.person_scope_affiliations, v_tables -> 'person_scope_affiliations');
  insert into public.events select * from jsonb_populate_recordset(null::public.events, private.backup_rows_v1(v_tables -> 'events', p_actor, null)) e
    where exists (select 1 from jsonb_array_elements(v_tables -> 'events') raw join auth.users u on u.id::text = raw ->> 'created_by' where raw ->> 'id' = e.id::text)
      or (e.event_type <> 'memory' and e.status = 'approved');
  insert into public.event_people select * from jsonb_populate_recordset(null::public.event_people, private.backup_rows_v1(v_tables -> 'event_people', p_actor, null)) ep
    where exists (select 1 from public.events e where e.id = ep.event_id);
  insert into public.account_link_requests select * from jsonb_populate_recordset(null::public.account_link_requests, private.backup_rows_v1(v_tables -> 'account_link_requests', p_actor, 'user_id'));
  insert into public.content_edit_requests select * from jsonb_populate_recordset(null::public.content_edit_requests, private.backup_rows_v1(v_tables -> 'content_edit_requests', p_actor, 'requested_by'));
  insert into public.relationship_change_requests select * from jsonb_populate_recordset(null::public.relationship_change_requests, private.backup_rows_v1(v_tables -> 'relationship_change_requests', p_actor, 'requested_by'));
  insert into public.profiles select * from jsonb_populate_recordset(null::public.profiles, private.backup_rows_v1(v_tables -> 'profiles', p_actor, 'id'));
  insert into public.family_moderator_assignments select * from jsonb_populate_recordset(null::public.family_moderator_assignments, private.backup_rows_v1(v_tables -> 'family_moderator_assignments', p_actor, 'user_id'));
  insert into public.moderator_scope_assignments select * from jsonb_populate_recordset(null::public.moderator_scope_assignments, private.backup_rows_v1(v_tables -> 'moderator_scope_assignments', p_actor, 'user_id'));
  insert into public.push_subscriptions select * from jsonb_populate_recordset(null::public.push_subscriptions, private.backup_rows_v1(v_tables -> 'push_subscriptions', p_actor, 'user_id'));
  insert into public.platform_stats select * from jsonb_populate_recordset(null::public.platform_stats, v_tables -> 'platform_stats');
  insert into public.site_visitors select * from jsonb_populate_recordset(null::public.site_visitors, private.backup_rows_v1(v_tables -> 'site_visitors', p_actor, null));
  insert into public.event_comments select * from jsonb_populate_recordset(null::public.event_comments, private.backup_rows_v1(v_tables -> 'event_comments', p_actor, 'user_id')) c
    where exists (select 1 from public.events e where e.id = c.event_id);

  if exists (select 1 from public.people p left join public.families f on f.id = p.family_id where p.family_id is not null and f.id is null)
    or exists (select 1 from public.person_relationships r left join public.people s on s.id = r.source_person_id left join public.people t on t.id = r.target_person_id where s.id is null or t.id is null)
    or exists (select 1 from public.person_family_memberships m left join public.people p on p.id = m.person_id left join public.families f on f.id = m.family_id where p.id is null or f.id is null)
    or exists (select 1 from public.family_units u left join public.people h on h.id = u.husband_person_id left join public.people w on w.id = u.wife_person_id left join public.families f on f.id = u.legacy_family_id where (u.husband_person_id is not null and h.id is null) or (u.wife_person_id is not null and w.id is null) or (u.legacy_family_id is not null and f.id is null))
    or exists (select 1 from public.lineages l left join public.people r on r.id = l.root_person_id left join public.people a on a.id = l.anchor_person_id where (l.root_person_id is not null and r.id is null) or (l.anchor_person_id is not null and a.id is null))
    or exists (select 1 from public.lineage_branches b left join public.lineages l on l.id = b.lineage_id left join public.people p on p.id = b.branch_person_id where l.id is null or p.id is null)
    or exists (select 1 from public.person_scope_affiliations a left join public.people p on p.id = a.person_id left join public.person_family_memberships m on m.id = a.legacy_membership_id where p.id is null or (a.legacy_membership_id is not null and m.id is null))
    or exists (select 1 from public.events e left join public.families f on f.id = e.family_id where e.family_id is not null and f.id is null)
    or exists (select 1 from public.event_people ep left join public.events e on e.id = ep.event_id left join public.people p on p.id = ep.person_id where e.id is null or p.id is null)
    or exists (select 1 from public.account_link_requests a left join public.people p on p.id = a.person_id where p.id is null)
    or exists (select 1 from public.family_moderator_assignments a left join public.profiles p on p.id = a.user_id left join public.families f on f.id = a.family_id where p.id is null or f.id is null)
    or exists (select 1 from public.moderator_scope_assignments a left join public.profiles u on u.id = a.user_id left join public.profiles b on b.id = a.assigned_by where u.id is null or (a.assigned_by is not null and b.id is null))
    or exists (select 1 from public.profiles p left join public.people pe on pe.id = p.linked_person_id where p.linked_person_id is not null and pe.id is null)
    or exists (select 1 from public.relationship_change_requests r left join public.person_relationships pr on pr.id = r.relationship_id left join public.people s on s.id = r.source_person_id left join public.people t on t.id = r.target_person_id where (r.relationship_id is not null and pr.id is null) or (r.source_person_id is not null and s.id is null) or (r.target_person_id is not null and t.id is null))
  then
    raise exception 'Restored backup failed relationship integrity validation.';
  end if;

  foreach v_table in array v_required_tables loop
    execute format('alter table public.%I enable trigger user', v_table);
  end loop;

  return jsonb_build_object(
    'ok', true,
    'restored_at', now(),
    'table_count', array_length(v_required_tables, 1),
    'total_rows', v_actual_total
  );
end;
$function$;

notify pgrst, 'reload schema';

commit;
