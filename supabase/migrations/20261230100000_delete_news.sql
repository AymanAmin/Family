-- Deleting a piece of news for good, with its pictures and recording, by whoever published it or an administrator.
-- The browser removes the files through the Storage API first (removing rows from storage.objects would leave the
-- files on disk); the function then refuses to delete the news while any of them is still there.
--
-- Backup scope: no new table. A restored backup brings the news back without its pictures, as files stay in Storage.

begin;

-- Owners can already remove their own files. Administrators only those that belong to a piece of news.
create policy memory_files_delete_admin on storage.objects for delete to authenticated
  using (bucket_id in ('memory-audio', 'memory-photos')
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active' and p.role in ('admin', 'super_admin'))
    and exists (select 1 from public.events e where e.photo_paths ? storage.objects.name or e.audio_path = storage.objects.name));

create function public.delete_event_v1(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(private.active_role(auth.uid()), '');
  v_event public.events;
begin
  if auth.uid() is null or v_role = '' then raise exception 'Authentication required'; end if;
  select * into v_event from public.events e where e.id = p_event_id for update;
  if not found then raise exception 'Event not found'; end if;
  if v_event.created_by is distinct from auth.uid() and v_role not in ('admin', 'super_admin') then raise exception 'Not allowed'; end if;
  if exists (select 1 from storage.objects o where (o.bucket_id = 'memory-photos' and v_event.photo_paths ? o.name)
    or (o.bucket_id = 'memory-audio' and o.name = v_event.audio_path)) then raise exception 'FILES_REMAIN'; end if;

  delete from public.event_reactions r where r.event_id = p_event_id;
  delete from public.content_edit_requests r where r.entity_type = 'events' and r.record_id = p_event_id and r.status = 'pending';
  update public.content_reports r set status = 'done', reviewed_by = auth.uid(), reviewed_at = now()
    where r.kind = 'event' and r.record_id = p_event_id and r.status = 'pending';
  -- People, comments and notifications of this news go with it (on delete cascade).
  delete from public.events e where e.id = p_event_id;
end;
$$;
revoke all on function public.delete_event_v1(uuid) from public, anon;
grant execute on function public.delete_event_v1(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
