-- Public thank-you page. Names and photos come only from the approved public record an account is
-- linked to. Accounts without one are counted, never named: no account name, email or id is returned.
create or replace function public.list_public_contributors_v1()
returns table(
  person_id uuid, full_name text, gender text, photo_url text,
  people_count bigint, relationships_count bigint, events_count bigint, total_count bigint
)
language sql
stable
security definer
set search_path to ''
as $function$
  with activity as (
    select p.created_by as user_id, 'person'::text as kind from public.people p where p.status = 'approved' and p.archived_at is null
    union all
    select r.created_by, 'relationship' from public.person_relationships r where r.status = 'approved'
    union all
    select e.created_by, 'event' from public.events e where e.status = 'approved'
    union all
    select f.created_by, 'family' from public.families f where f.status = 'approved'
    union all
    select m.created_by, 'membership' from public.person_family_memberships m where m.status = 'approved'
    union all
    select c.requested_by, 'edit' from public.content_edit_requests c where c.status = 'approved'
  ), owned as (
    select a.kind, linked.id as person_id, linked.full_name, linked.gender, linked.photo_url,
      coalesce(linked.id, a.user_id) as owner_id
    from activity a
    join public.profiles pr on pr.id = a.user_id and pr.account_status = 'active'
    left join public.people linked on linked.id = pr.linked_person_id and linked.status = 'approved' and linked.archived_at is null
  )
  select o.person_id, o.full_name, o.gender, o.photo_url,
    count(*) filter (where o.kind = 'person')::bigint,
    count(*) filter (where o.kind = 'relationship')::bigint,
    count(*) filter (where o.kind = 'event')::bigint,
    count(*)::bigint
  from owned o
  group by o.owner_id, o.person_id, o.full_name, o.gender, o.photo_url
  order by count(*) desc, o.full_name nulls last
  limit 60;
$function$;

revoke all on function public.list_public_contributors_v1() from public;
grant execute on function public.list_public_contributors_v1() to anon, authenticated, service_role;
