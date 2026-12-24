-- The ♫ tab on an artist's Waves profile: trdds pinned to its top, and up to five fans' waves shown over them (src/worker/artist-music.js).
create table if not exists public.app_music_pins (artist_id bigint not null references public.app_artists(id) on delete cascade, track_id bigint not null references public.app_tracks(id) on delete cascade, created_at timestamptz not null default now(), primary key (artist_id, track_id));
create index if not exists app_music_pins_track on public.app_music_pins (track_id);
create table if not exists public.app_fan_spotlight (artist_id bigint not null references public.app_artists(id) on delete cascade, wave_id bigint not null references public.app_waves(id) on delete cascade, place smallint not null default 0, created_at timestamptz not null default now(), primary key (artist_id, wave_id));
create index if not exists app_fan_spotlight_wave on public.app_fan_spotlight (wave_id);
alter table public.app_music_pins enable row level security;
alter table public.app_fan_spotlight enable row level security;
revoke all on public.app_music_pins, public.app_fan_spotlight from anon, authenticated;
grant select, insert, update, delete on public.app_music_pins, public.app_fan_spotlight to service_role;

-- How many waves anyone may come across use each of an artist's trdds, and whether the artist made one with it.
create or replace function public.app_music_uses(p_artist bigint, p_account bigint) returns table (track_id bigint, uses bigint, made boolean)
language sql stable set search_path = '' as $$
  with mine as (select t.id from public.app_tracks t where t.artist_id = p_artist and t.published = 1),
  used as (
    select m.id as tid, w.id as wid, w.explore, w.account_id from mine m join public.app_waves w on w.track_id = m.id where w.status = 'live'
    union
    select m.id, w.id, w.explore, w.account_id from mine m join public.app_waves w on w.matched_track_id = m.id where w.status = 'live')
  select u.tid, count(*) filter (where u.explore), bool_or(p_account > 0 and u.account_id = p_account) from used u group by u.tid
$$;
revoke all on function public.app_music_uses(bigint, bigint) from public, anon, authenticated;
grant execute on function public.app_music_uses(bigint, bigint) to service_role;

-- Trdds whose length isn't known yet, read from their files a few at a time.
create index if not exists app_tracks_no_length on public.app_tracks (id) where duration_ms is null and media_url <> '';
