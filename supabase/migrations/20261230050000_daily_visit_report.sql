-- Daily visit log and report for the primary administrator.
-- One row per browser per day. Keeps coarse facts only: country, kind of device, system, browser,
-- and the site the visitor came from. No IP address, no user agent string, no names.
--
-- Backup scope: operational statistics, not recoverable Family data, so the table is deliberately
-- left out of the backup manifest and restore list. Restoring a backup does not touch it.

begin;

create table public.site_visits (
  day date not null,
  visitor_key uuid not null,
  is_new boolean not null,
  is_member boolean not null default false,
  visits integer not null default 1 check (visits > 0),
  country text check (country ~ '^[A-Z]{2}$'),
  device text not null,
  os text not null,
  browser text not null,
  source text not null,
  installed boolean not null default false,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (day, visitor_key)
);

create index site_visits_last_at_idx on public.site_visits (last_at desc);

alter table public.site_visits enable row level security;
revoke all on table public.site_visits from public, anon, authenticated;

-- Replaces record_site_visit in the current app; the old function stays for pages that are still open.
create function public.record_site_visit_v2(
  p_visitor_key uuid, p_device text, p_os text, p_browser text, p_source text,
  p_installed boolean default false, p_zone_country text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Asia/Riyadh')::date;
  v_first timestamptz;
  v_network text;
  v_country text;
begin
  if p_visitor_key is null then return; end if;

  select v.first_seen into v_first from public.site_visitors v where v.visitor_key = p_visitor_key;
  perform public.record_site_visit(p_visitor_key);

  -- The network's country, except in Sudan, where many use a VPN and the phone's own zone is right.
  begin
    v_network := upper(nullif(current_setting('request.headers', true), '')::json ->> 'cf-ipcountry');
  exception when others then
    v_network := null;
  end;
  if v_network !~ '^[A-Z]{2}$' or v_network = 'XX' then v_network := null; end if;
  if p_zone_country !~ '^[A-Z]{2}$' then p_zone_country := null; end if;
  v_country := case when p_zone_country = 'SD' then 'SD' else coalesce(v_network, p_zone_country) end;

  insert into public.site_visits as s (day, visitor_key, is_new, is_member, country, device, os, browser, source, installed)
  values (
    v_day, p_visitor_key,
    v_first is null or (v_first at time zone 'Asia/Riyadh')::date = v_day,
    auth.uid() is not null, v_country,
    case when p_device in ('mobile', 'tablet', 'desktop') then p_device else 'other' end,
    case when p_os in ('android', 'ios', 'windows', 'mac', 'linux') then p_os else 'other' end,
    case when p_browser in ('chrome', 'safari', 'samsung', 'firefox', 'edge', 'opera', 'inapp') then p_browser else 'other' end,
    case when p_source in ('direct', 'share', 'whatsapp', 'facebook', 'instagram', 'x', 'telegram', 'youtube', 'tiktok', 'google', 'notification') then p_source else 'other' end,
    coalesce(p_installed, false)
  )
  on conflict (day, visitor_key) do update set
    -- Opening again within half an hour is the same visit.
    visits = s.visits + case when s.last_at < now() - interval '30 minutes' then 1 else 0 end,
    is_member = s.is_member or excluded.is_member,
    installed = s.installed or excluded.installed,
    country = coalesce(excluded.country, s.country),
    source = case when s.source = 'direct' then excluded.source else s.source end,
    last_at = now();
end;
$$;

revoke all on function public.record_site_visit_v2(uuid, text, text, text, text, boolean, text) from public;
grant execute on function public.record_site_visit_v2(uuid, text, text, text, text, boolean, text) to anon, authenticated;

create function public.get_visit_report_v1(p_days integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Riyadh')::date;
  v_days integer := least(greatest(coalesce(p_days, 7), 1), 90);
  v_from date := v_today - (v_days - 1);
  v_result jsonb;
begin
  if not private.is_primary_admin(auth.uid()) then raise exception 'NOT_PRIMARY_ADMIN'; end if;

  with rows as (
    select * from public.site_visits s where s.day between v_from and v_today
  ), people as (
    -- One line per visitor in the period, described by the latest day.
    select distinct on (r.visitor_key) r.visitor_key, r.country, r.device, r.os, r.browser, r.source, r.installed,
      bool_or(r.is_new) over (partition by r.visitor_key) as is_new,
      bool_or(r.is_member) over (partition by r.visitor_key) as is_member
    from rows r order by r.visitor_key, r.day desc
  ), groups as (
    select 'country' as kind, coalesce(country, '') as key, count(*) as n from people group by 2
    union all select 'device', case when device = 'mobile' and os in ('android', 'ios') then os when device = 'desktop' then 'desktop' when device = 'tablet' then 'tablet' else 'other' end, count(*) from people group by 2
    union all select 'browser', browser, count(*) from people group by 2
    union all select 'source', source, count(*) from people group by 2
  )
  select jsonb_build_object(
    'days', v_days,
    'since', (select min(day) from public.site_visits),
    'visitors', (select count(*) from people),
    'visits', (select coalesce(sum(visits), 0) from rows),
    'new', (select count(*) from people where is_new),
    'members', (select count(*) from people where is_member),
    'installed', (select count(*) from people where installed),
    'yesterday', (select count(*) from public.site_visits where day = v_today - 1),
    'daily', (select jsonb_agg(jsonb_build_object('day', d.day, 'new', coalesce(c.fresh, 0), 'returning', coalesce(c.back, 0), 'visits', coalesce(c.visits, 0)) order by d.day)
      from (select v_from + i as day from generate_series(0, v_days - 1) i) d
      left join (select day, count(*) filter (where is_new) as fresh, count(*) filter (where not is_new) as back, sum(visits) as visits from rows group by day) c on c.day = d.day),
    'groups', (select coalesce(jsonb_object_agg(kind, list), '{}'::jsonb) from (select kind, jsonb_agg(jsonb_build_object('key', key, 'count', n) order by n desc, key) as list from groups group by kind) g),
    'recent', (select coalesce(jsonb_agg(to_jsonb(x) order by x.last_at desc), '[]'::jsonb) from (
      select r.last_at, r.is_new, r.is_member, r.visits, r.country, r.device, r.os, r.browser, r.source, r.installed, v.first_seen
      from rows r left join public.site_visitors v on v.visitor_key = r.visitor_key
      order by r.last_at desc limit 40) x)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.get_visit_report_v1(integer) from public, anon;
grant execute on function public.get_visit_report_v1(integer) to authenticated;

notify pgrst, 'reload schema';

commit;
