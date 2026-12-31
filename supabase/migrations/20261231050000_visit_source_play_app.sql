-- Visits opened from the Google Play app get their own source, 'play', instead of 'other'.
-- Only the function changes: no table, column or stored row does, so backup and restore are unaffected.

begin;

create or replace function public.record_site_visit_v2(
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
    case when p_source in ('direct', 'play', 'share', 'whatsapp', 'facebook', 'instagram', 'x', 'telegram', 'youtube', 'tiktok', 'google', 'notification') then p_source else 'other' end,
    coalesce(p_installed, false)
  )
  on conflict (day, visitor_key) do update set
    -- Opening again within half an hour is the same visit.
    visits = s.visits + case when s.last_at < now() - interval '30 minutes' then 1 else 0 end,
    is_member = s.is_member or excluded.is_member,
    installed = s.installed or excluded.installed,
    country = coalesce(excluded.country, s.country),
    -- Opening the Google Play app counts as the app, even after a link earlier that day.
    source = case when s.source = 'direct' or excluded.source = 'play' then excluded.source else s.source end,
    last_at = now();
end;
$$;

notify pgrst, 'reload schema';

commit;
