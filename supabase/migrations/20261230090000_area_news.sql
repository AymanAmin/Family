-- News about the area as a whole (hospital, school, road, council), kept apart from the families' own occasions.
-- It is about no person, so it links to none. Comments, reactions, reports and review work as for any other news.
--
-- Backup scope: these are rows of public.events, already in the full backup and restore. Picture files stay in Storage.

begin;

alter table public.events drop constraint events_event_type_check;
alter table public.events add constraint events_event_type_check
  check (event_type in ('death', 'wedding', 'birth', 'naming', 'graduation', 'general', 'other', 'memory', 'community'));

-- Up to three pictures with a memory, up to six with news of the area.
alter table public.events drop constraint events_check1;
alter table public.events add constraint events_photo_paths_check
  check (photo_paths is null or (
    photo_paths::text ~ '^\["[0-9a-f-]{36}/[0-9a-f-]{36}\.webp"(, "[0-9a-f-]{36}/[0-9a-f-]{36}\.webp"){0,5}\]$'
    and (event_type = 'community' or (event_type = 'memory' and jsonb_array_length(photo_paths) <= 3))));

create function public.create_area_news_v1(p_title text, p_text text, p_event_date date default null, p_place text default null, p_photo_paths jsonb default null)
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
  if char_length(trim(coalesce(p_title, ''))) not between 3 and 200 then raise exception 'Title is required'; end if;
  if v_text is null then raise exception 'Text is required'; end if;
  if char_length(v_text) > 12000 then raise exception 'Text is too long'; end if;
  if v_photos is not null then
    if jsonb_typeof(v_photos) <> 'array' then raise exception 'Invalid pictures'; end if;
    if exists (select 1 from jsonb_array_elements_text(v_photos) x(path) where split_part(x.path, '/', 1) is distinct from auth.uid()::text) then
      raise exception 'Picture belongs to another account';
    end if;
  end if;

  insert into public.events (event_type, title, description, event_date, location_name, photo_paths, created_by, status, approved_by, approved_at)
  values ('community', trim(p_title), v_text, p_event_date, nullif(left(trim(coalesce(p_place, '')), 160), ''), v_photos, auth.uid(),
    case when v_direct then 'approved' else 'pending' end,
    case when v_direct then auth.uid() end, case when v_direct then now() end)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.create_area_news_v1(text, text, date, text, jsonb) from public, anon;
grant execute on function public.create_area_news_v1(text, text, date, text, jsonb) to authenticated;

-- Deleting an account removes its files, so the news it published stays without pictures.
do $do$
declare
  d text := pg_get_functiondef('public.delete_my_account_v1()'::regprocedure);
  a text := '  update public.events set created_by = v_keeper where created_by = v_user;';
begin
  if (length(d) - length(replace(d, a, ''))) <> length(a) then raise exception 'delete_my_account_v1 has changed'; end if;
  execute replace(d, a, '  update public.events set created_by = v_keeper, photo_paths = null where created_by = v_user;');
end
$do$;

notify pgrst, 'reload schema';

commit;
