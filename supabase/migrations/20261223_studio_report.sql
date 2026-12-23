-- LuKa Studio: the numbers for any range against the same length before it, one song's own numbers, and an artist's answer under a comment.
create or replace function public.app_studio_report(p_artist bigint, p_days int) returns json
language sql stable security definer set search_path to 'public' as $$
  with span as (select greatest(1, least(coalesce(p_days, 28), 730)) as n),
  a as (select (current_date - (n - 1))::date as since, (current_date - (2 * n - 1))::date as before from span),
  t as (select id from app_tracks where artist_id = p_artist),
  l as (select track_id, day from app_track_listens where track_id in (select id from t) and day >= (select before from a)),
  p as (select distinct device_hash, day from app_plays where artist_id = p_artist and day >= (select before from a)),
  first_day as (select device_hash, min(day) as day from app_plays where artist_id = p_artist group by device_hash),
  f as (select created_at::date as day from app_follows where artist_id = p_artist and created_at >= (select before from a)),
  k as (select item_id, created_at::date as day from app_likes where item_id in (select id from t) and created_at >= (select before from a)),
  c as (select track_id, created_at::date as day from app_comments where track_id in (select id from t) and created_at >= (select before from a)),
  s as (select i.item_id, i.created_at::date as day from app_playlist_items i where i.item_id in (select id from t) and i.created_at >= (select before from a)),
  days as (select generate_series((select since from a), current_date, interval '1 day')::date as d)
  select json_build_object(
    'days', (select json_agg(json_build_object('day', d,
        'plays', (select count(*) from l where l.day = d), 'listeners', (select count(*) from p where p.day = d),
        'followers', (select count(*) from f where f.day = d), 'likes', (select count(*) from k where k.day = d)) order by d) from days),
    'now', json_build_object(
        'plays', (select count(*) from l where day >= (select since from a)), 'listeners', (select count(distinct device_hash) from p where day >= (select since from a)),
        'followers', (select count(*) from f where day >= (select since from a)), 'likes', (select count(*) from k where day >= (select since from a)),
        'comments', (select count(*) from c where day >= (select since from a)), 'saves', (select count(*) from s where day >= (select since from a))),
    'was', json_build_object(
        'plays', (select count(*) from l where day < (select since from a)), 'listeners', (select count(distinct device_hash) from p where day < (select since from a)),
        'followers', (select count(*) from f where day < (select since from a)), 'likes', (select count(*) from k where day < (select since from a)),
        'comments', (select count(*) from c where day < (select since from a)), 'saves', (select count(*) from s where day < (select since from a))),
    'fresh', (select count(*) from first_day where day >= (select since from a)),
    'songs', (select coalesce(json_agg(x), '[]'::json) from (
        select track_id as id, count(*) filter (where day >= (select since from a)) as plays, count(*) filter (where day < (select since from a)) as was
        from l group by track_id having count(*) filter (where day >= (select since from a)) > 0 order by 2 desc, 1 desc limit 20) x),
    'cities', (select coalesce(json_agg(x), '[]'::json) from (
        select city, country, sum(count)::int as plays from app_play_cities where artist_id = p_artist and day >= (select since from a) group by city, country order by 3 desc limit 15) x)
  )
$$;
create or replace function public.app_studio_song(p_track bigint, p_days int) returns json
language sql stable security definer set search_path to 'public' as $$
  with me as (select id, artist_id from app_tracks where id = p_track),
  span as (select greatest(1, least(coalesce(p_days, 28), 365)) as n),
  days as (select generate_series(current_date - ((select n from span) - 1), current_date, interval '1 day')::date as d),
  l as (select day, device_hash from app_track_listens where track_id = p_track),
  al as (select track_id, day, min(day) over (partition by track_id) as born from app_track_listens where track_id in (select id from app_tracks where artist_id = (select artist_id from me) and id <> p_track and published = 1)),
  others as (select track_id, count(*) as n from al where day < born + 7 group by track_id),
  wk as (select count(*) as n from l where day < (select min(day) from l) + 7)
  select json_build_object(
    'days', (select json_agg(json_build_object('day', d, 'plays', (select count(*) from l where l.day = d)) order by d) from days),
    'plays', (select count(*) from l), 'listeners', (select count(distinct device_hash) from l),
    'again', (select count(*) from (select device_hash from l group by device_hash having count(*) > 1) x),
    'likes', (select count(*) from app_likes where item_id = p_track), 'comments', (select count(*) from app_comments where track_id = p_track),
    'saves', (select count(*) from app_playlist_items where item_id = p_track), 'reposts', (select count(*) from app_reposts where track_id = p_track),
    'waves', (select count(*) from app_waves where status = 'live' and coalesce(track_id, matched_track_id) = p_track),
    'week', (select n from wk), 'typical', (select round(avg(n), 1) from others),
    'rank', (select count(*) + 1 from others where n > (select n from wk)), 'of', (select count(*) + 1 from others)
  )
$$;
revoke all on function public.app_studio_report(bigint, int) from public, anon, authenticated;
revoke all on function public.app_studio_song(bigint, int) from public, anon, authenticated;
grant execute on function public.app_studio_report(bigint, int), public.app_studio_song(bigint, int) to service_role;
alter table public.app_comments add column if not exists reply text, add column if not exists reply_at timestamptz, add column if not exists hearted boolean not null default false, add column if not exists seen_by_artist boolean not null default false;
