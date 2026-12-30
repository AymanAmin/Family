-- Who published a piece of news, shown on its page the same way as the writer of a comment: the name in the record
-- when the account is linked, otherwise the account's own name, and never an email.
--
-- Backup scope: read-only function, no new data.

begin;

create function public.get_event_publisher_v1(p_event_id uuid)
returns table (name text, person_id uuid, photo text, gender text, published_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select private.account_name(e.created_by), p.id, p.photo_url, p.gender, coalesce(e.approved_at, e.created_at)
  from public.events e
  left join public.profiles pr on pr.id = e.created_by
  left join public.people p on p.id = pr.linked_person_id and p.status = 'approved' and p.archived_at is null
  where e.id = p_event_id and e.status = 'approved';
$$;
revoke all on function public.get_event_publisher_v1(uuid) from public;
grant execute on function public.get_event_publisher_v1(uuid) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
