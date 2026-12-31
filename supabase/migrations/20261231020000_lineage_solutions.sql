-- Lineage review that proposes answers, for administrators. It only reads; nothing is linked until someone approves.
--
-- A missing father is looked for in the name itself ("عبدالله احمد شريف" is the son of an "احمد شريف ..."), in the
-- recorded brothers and sisters, and in the mother's husband. A missing mother in the brothers and sisters and the
-- father's wife. Clues add up, the best one is proposed, and equal ones are offered as a choice.
--
-- Backup scope: read-only function, no new data.

begin;

create function private.name_words(p_name text)
returns text[]
language sql
stable
set search_path = ''
as $$
  select string_to_array(trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(public.normalize_arabic_name(p_name),
    '\(.*?\)', '', 'g'), '(^| )(عبد|ابو) ', '\1\2', 'g'), ' (الدين|الله)( |$)', '\1\2', 'g'), '\s+', ' ', 'g')), ' ');
$$;
revoke all on function private.name_words(text) from public, anon, authenticated;

create function public.get_lineage_solutions_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(private.active_role(auth.uid()), '') not in ('admin', 'super_admin') then raise exception 'Administrator access required' using errcode = '42501'; end if;
  return (
    with recursive person as materialized (
      select p.id, p.full_name, p.gender, p.birth_year, private.name_words(p.full_name) as words,
        jsonb_build_object('id', p.id, 'name', p.full_name, 'gender', p.gender, 'photo', p.photo_url) as card
      from public.people p where p.status = 'approved' and p.archived_at is null
    ), edge as materialized (
      select x.parent_id, x.child_id, a.gender from public.canonical_parent_edges x join person a on a.id = x.parent_id join person b on b.id = x.child_id
    ), has as materialized (
      select p.id, count(e.parent_id) filter (where e.gender = 'male') as fathers, count(e.parent_id) filter (where e.gender = 'female') as mothers,
        count(e.parent_id) filter (where e.parent_id is not null and e.gender is null) as unknown
      from person p left join edge e on e.child_id = p.id group by p.id
    ), pair as materialized (
      select r.source_person_id as a, r.target_person_id as b, r.relation_type as kind from public.person_relationships r where r.status = 'approved' and r.relation_type in ('spouse', 'sibling')
      union
      select r.target_person_id, r.source_person_id, r.relation_type from public.person_relationships r where r.status = 'approved' and r.relation_type in ('spouse', 'sibling')
    ), above(id, top) as (
      select e.child_id, e.parent_id from edge e
      union
      select a.id, e.parent_id from above a join edge e on e.child_id = a.top
    ), named as (
      select k.id as child, f.id as parent, least(cardinality(k.words) - 1, cardinality(f.words)) as same, cardinality(f.words) as own, cardinality(k.words) - 1 as asked
      from has h join person k on k.id = h.id join person f on f.gender = 'male' and f.words[1] = k.words[2]
        and f.words[1:least(cardinality(k.words) - 1, cardinality(f.words))] = k.words[2:1 + least(cardinality(k.words) - 1, cardinality(f.words))]
      where h.fathers = 0 and h.unknown = 0 and cardinality(k.words) >= 3 and cardinality(f.words) >= 2
    ), clue as (
      -- A two-word name that fits a longer one is too common to stand alone.
      select child, 'father' as slot, parent, 'name' as why, same * 10 - case when same = 2 and own < asked then 10 else 0 end as score from named
      union
      select h.id, 'father', e.parent_id, 'sibling', 25 from has h join pair s on s.a = h.id and s.kind = 'sibling' join edge e on e.child_id = s.b and e.gender = 'male' where h.fathers = 0 and h.unknown = 0
      union
      select h.id, 'father', s.b, 'spouse', 15 from has h join edge e on e.child_id = h.id and e.gender = 'female' join pair s on s.a = e.parent_id and s.kind = 'spouse' join person f on f.id = s.b and f.gender = 'male' where h.fathers = 0 and h.unknown = 0
      union
      select h.id, 'mother', e.parent_id, 'sibling', 25 from has h join pair s on s.a = h.id and s.kind = 'sibling' join edge e on e.child_id = s.b and e.gender = 'female' where h.fathers = 1 and h.mothers = 0
      union
      select h.id, 'mother', m.parent_id, 'brothers', 10 from has h join edge f on f.child_id = h.id and f.gender = 'male' join edge x on x.parent_id = f.parent_id and x.child_id <> h.id join edge m on m.child_id = x.child_id and m.gender = 'female' where h.fathers = 1 and h.mothers = 0
      union
      select h.id, 'mother', s.b, 'spouse', 15 from has h join edge f on f.child_id = h.id and f.gender = 'male' join pair s on s.a = f.parent_id and s.kind = 'spouse' join person w on w.id = s.b and w.gender = 'female' where h.fathers = 1 and h.mothers = 0
    ), total as (
      select c.child, c.slot, c.parent, sum(c.score)::integer as score, array_agg(c.why order by c.why) as why
      from clue c join person k on k.id = c.child join person f on f.id = c.parent
      where c.parent <> c.child
        and not exists (select 1 from pair q where q.a = c.child and q.b = c.parent)
        and not exists (select 1 from above z where z.id = c.parent and z.top = c.child)
        and (k.birth_year is null or f.birth_year is null or f.birth_year <= k.birth_year - 13)
      group by c.child, c.slot, c.parent
    ), best as materialized (
      select t.*, count(*) over (partition by t.child, t.slot) as ties
      from (select x.*, max(x.score) over (partition by x.child, x.slot) as top from total x) t
      where t.score = t.top and t.score >= 15
    ), solution as (
      select b.slot, b.parent, min(b.score) as score, (select array_agg(distinct w.y order by w.y) from best v, unnest(v.why) w(y) where v.slot = b.slot and v.parent = b.parent and v.ties = 1) as why,
        jsonb_agg(k.card || jsonb_build_object('score', b.score) order by k.full_name) as children
      from best b join person k on k.id = b.child where b.ties = 1 group by b.slot, b.parent
    ), choice as (
      select b.child, b.slot, max(b.score) as score, jsonb_agg(f.card order by f.full_name) as options
      from best b join person f on f.id = b.parent where b.ties between 2 and 4 group by b.child, b.slot
    ), motherless as (
      select e.parent_id as father, jsonb_agg(k.card order by k.full_name) as children, count(*) as n
      from has h join edge e on e.child_id = h.id and e.gender = 'male' join person k on k.id = h.id
      where h.fathers = 1 and h.mothers = 0 and h.unknown = 0 and not exists (select 1 from best b where b.child = h.id and b.slot = 'mother' and b.ties <= 4)
      group by e.parent_id
    ), fatherless as (
      select h.id, m.card as mother from has h join edge e on e.child_id = h.id and e.gender = 'female' join person m on m.id = e.parent_id
      where h.mothers = 1 and h.fathers = 0 and h.unknown = 0 and not exists (select 1 from best b where b.child = h.id and b.slot = 'father' and b.ties <= 4)
    ), ungendered as (
      select f.id, f.card, count(*) as n, jsonb_agg(k.card order by k.full_name) as children,
        case when bool_or(k.words[2] = f.words[1]) or exists (select 1 from pair s join person w on w.id = s.b and w.gender = 'female' where s.a = f.id and s.kind = 'spouse') then 'male'
          when exists (select 1 from pair s join person w on w.id = s.b and w.gender = 'male' where s.a = f.id and s.kind = 'spouse') then 'female' end as likely
      from edge e join person f on f.id = e.parent_id join person k on k.id = e.child_id where e.gender is null group by f.id, f.card, f.words
    ), twin as (
      select distinct a.id as a, b.id as b from person a join person b on a.id < b.id and a.words[1] = b.words[1] and a.gender is not distinct from b.gender
        and least(cardinality(a.words), cardinality(b.words)) >= 2
        and a.words[1:least(cardinality(a.words), cardinality(b.words))] = b.words[1:least(cardinality(a.words), cardinality(b.words))]
        and not (a.full_name ~ '\(' and b.full_name ~ '\(')
      where (a.words = b.words and cardinality(a.words) >= 3)
        or exists (select 1 from edge x join edge y on y.parent_id = x.parent_id where x.child_id = a.id and y.child_id = b.id)
    ), weight as (
      select p.id, (select count(*) from edge e where e.parent_id = p.id) as children, (select count(*) from public.person_relationships r where r.status = 'approved' and p.id in (r.source_person_id, r.target_person_id)) as links
      from person p where p.id in (select a from twin union select b from twin)
    )
    select jsonb_build_object(
      'solutions', coalesce((select jsonb_agg(jsonb_build_object('slot', s.slot, 'parent', p.card, 'score', s.score, 'why', to_jsonb(s.why), 'children', s.children) order by s.score desc, jsonb_array_length(s.children) desc, p.full_name) from solution s join person p on p.id = s.parent), '[]'::jsonb),
      'choices', coalesce((select jsonb_agg(jsonb_build_object('slot', c.slot, 'child', k.card, 'options', c.options) order by c.score desc, k.full_name) from choice c join person k on k.id = c.child), '[]'::jsonb),
      'genders', coalesce((select jsonb_agg(jsonb_build_object('person', u.card, 'likely', u.likely, 'children', u.children) order by u.n desc) from ungendered u), '[]'::jsonb),
      'motherless', coalesce((select jsonb_agg(jsonb_build_object('father', p.card, 'children', m.children) order by m.n desc, p.full_name) from motherless m join person p on p.id = m.father), '[]'::jsonb),
      'fatherless', coalesce((select jsonb_agg(jsonb_build_object('child', k.card, 'mother', f.mother) order by k.full_name) from fatherless f join person k on k.id = f.id), '[]'::jsonb),
      'twins', coalesce((select jsonb_agg(jsonb_build_object('a', a.card || jsonb_build_object('children', x.children, 'links', x.links), 'b', b.card || jsonb_build_object('children', y.children, 'links', y.links)) order by a.full_name) from twin t join person a on a.id = t.a join person b on b.id = t.b join weight x on x.id = t.a join weight y on y.id = t.b), '[]'::jsonb),
      'conflicts', coalesce((select jsonb_agg(jsonb_build_object('person', k.card, 'parents', (select jsonb_agg(p.card order by p.full_name) from edge e join person p on p.id = e.parent_id where e.child_id = k.id)) order by k.full_name) from has h join person k on k.id = h.id where h.fathers > 1 or h.mothers > 1), '[]'::jsonb))
  );
end;
$$;
revoke all on function public.get_lineage_solutions_v1() from public, anon;
grant execute on function public.get_lineage_solutions_v1() to authenticated;

notify pgrst, 'reload schema';

commit;
