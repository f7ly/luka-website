-- Content ID, like TikTok's: each song of the artists who have it on gets a sound print; every wave
-- with its own sound is checked against them, and a wave that has one of those songs in it is linked
-- to that song (shown under the wave, counted on the song's sound page and in LuKa Studio).
create table if not exists public.app_track_prints (
  track_id bigint primary key references public.app_tracks (id) on delete cascade,
  print text not null,
  seconds real not null default 0,
  made_at timestamptz not null default now()
);
alter table public.app_track_prints enable row level security;
alter table public.app_artists add column if not exists content_id boolean not null default false;
update public.app_artists set content_id = true where account_id is not null;
alter table public.app_waves add column if not exists matched_track_id bigint;
alter table public.app_waves add column if not exists match_offset real;
alter table public.app_waves add column if not exists match_score real;
alter table public.app_waves add column if not exists content_checked_at timestamptz;
create index if not exists app_waves_matched on public.app_waves (matched_track_id) where matched_track_id is not null;
grant select, insert, update, delete on public.app_track_prints to service_role;

create or replace function public.app_studio_sounds(p_artist bigint)
 returns json language sql stable security definer set search_path to 'public'
as $function$
  with w as (
    select id, coalesce(track_id, matched_track_id) as track_id, views, likes, poster_path from app_waves
    where status = 'live' and (visibility is null or visibility = 'everyone')
      and (track_id in (select id from app_tracks where artist_id = p_artist)
        or matched_track_id in (select id from app_tracks where artist_id = p_artist))
  )
  select json_build_object(
    'waves', (select count(*) from w),
    'views', (select coalesce(sum(views), 0) from w),
    'sounds', (select coalesce(json_agg(s), '[]'::json) from (select track_id, count(*) as waves, coalesce(sum(views), 0) as views from w group by track_id order by count(*) desc, sum(views) desc limit 10) s),
    'top', (select coalesce(json_agg(x), '[]'::json) from (select id, poster_path, views, likes from w order by views desc, id desc limit 12) x)
  )
$function$;
revoke all on function public.app_studio_sounds(bigint) from public;
grant execute on function public.app_studio_sounds(bigint) to service_role;
