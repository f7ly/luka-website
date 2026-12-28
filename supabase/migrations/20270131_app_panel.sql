-- The control panel inside the app: the last days as three lines, the same length before them, and the most played songs.
create or replace function public.app_panel_pulse(p_days integer default 30) returns jsonb language sql stable security definer set search_path to 'public' as $$
  with span as (select greatest(7, least(coalesce(p_days, 30), 90)) as n, (now() at time zone 'Asia/Riyadh')::date as today),
  days as (select generate_series(s.today - (s.n - 1), s.today, interval '1 day')::date as day from span s),
  heard as (select l.day, count(*) n from app_track_listens l, span s where l.day > s.today - 2 * s.n group by l.day),
  came as (select (p.created_at at time zone 'Asia/Riyadh')::date as day, count(*) n from app_listeners p, span s where p.created_at > now() - make_interval(days => 2 * s.n + 1) group by 1),
  seen as (select v.visit_date::date as day, v.visits::bigint n from site_visits v, span s where v.visit_date >= to_char(s.today - 2 * s.n, 'YYYY-MM-DD')),
  top as (select l.track_id, count(*) n from app_track_listens l, span s where l.day > s.today - s.n group by l.track_id order by n desc, l.track_id desc limit 60)
  select jsonb_build_object(
    'days', (select jsonb_agg(jsonb_build_object('day', d.day, 'listens', coalesce(h.n, 0), 'people', coalesce(c.n, 0), 'visits', coalesce(v.n, 0)) order by d.day) from days d left join heard h using (day) left join came c using (day) left join seen v using (day)),
    'before', (select jsonb_build_object('listens', coalesce((select sum(n) from heard where day <= s.today - s.n), 0), 'people', coalesce((select sum(n) from came where day <= s.today - s.n), 0), 'visits', coalesce((select sum(n) from seen where day <= s.today - s.n), 0)) from span s),
    'top', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'artist', coalesce(a.name, ''), 'art', t.artwork_url, 'n', x.n) order by x.n desc, t.id desc)
      from (select * from top) x join app_tracks t on t.id = x.track_id left join app_artists a on a.id = t.artist_id where t.published = 1 and coalesce(a.removed, false) = false), '[]'::jsonb))
$$;
revoke all on function public.app_panel_pulse(integer) from public, anon, authenticated;
grant execute on function public.app_panel_pulse(integer) to service_role;
