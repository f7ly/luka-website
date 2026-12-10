-- LuKa Studio numbers counted in the database (exact at any size; reading rows into the Worker
-- stopped at 1000 rows).

-- The channel: followers, listeners per day for 28 days (one phone once a day), and everyone in that time.
create or replace function public.app_studio_stats(p_artist bigint)
returns json language sql stable security definer set search_path = public as $$
  with days as (select (current_date - g)::date as d from generate_series(0, 27) g),
  p as (select day, device_hash from app_plays where artist_id = p_artist and day >= current_date - 27)
  select json_build_object(
    'followers', (select count(*) from app_follows where artist_id = p_artist),
    'everyone', (select count(distinct device_hash) from p),
    'daily', (select json_agg(json_build_object('day', days.d, 'listeners', coalesce(c.n, 0)) order by days.d)
              from days left join (select day, count(distinct device_hash) n from p group by day) c on c.day = days.d)
  )
$$;

-- Each song of the artist: all listens, the last 28 days, likes and emoji reactions.
create or replace function public.app_studio_track_stats(p_artist bigint)
returns table (track_id bigint, listens bigint, listens28 bigint, likes bigint, reactions json)
language sql stable security definer set search_path = public as $$
  select t.id,
    (select count(*) from app_track_listens l where l.track_id = t.id),
    (select count(*) from app_track_listens l where l.track_id = t.id and l.day >= current_date - 27),
    (select count(*) from app_likes k where k.item_id = t.id),
    (select coalesce(json_object_agg(e.emoji, e.n), '{}'::json) from (select r.emoji, count(*) n from app_reactions r where r.track_id = t.id group by r.emoji) e)
  from app_tracks t where t.artist_id = p_artist
$$;

-- The artist's songs on Waves: how many public waves use them, their views, the songs used most and
-- the most watched waves.
create or replace function public.app_studio_sounds(p_artist bigint)
returns json language sql stable security definer set search_path = public as $$
  with w as (
    select id, track_id, views, likes, poster_path from app_waves
    where status = 'live' and (visibility is null or visibility = 'everyone')
      and track_id in (select id from app_tracks where artist_id = p_artist)
  )
  select json_build_object(
    'waves', (select count(*) from w),
    'views', (select coalesce(sum(views), 0) from w),
    'sounds', (select coalesce(json_agg(s), '[]'::json) from (select track_id, count(*) as waves, coalesce(sum(views), 0) as views from w group by track_id order by count(*) desc, sum(views) desc limit 10) s),
    'top', (select coalesce(json_agg(x), '[]'::json) from (select id, poster_path, views, likes from w order by views desc, id desc limit 12) x)
  )
$$;

revoke all on function public.app_studio_stats(bigint) from public, anon, authenticated;
revoke all on function public.app_studio_track_stats(bigint) from public, anon, authenticated;
revoke all on function public.app_studio_sounds(bigint) from public, anon, authenticated;
