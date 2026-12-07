-- What each account listens to (kept with the account, not the phone), for its own mixes.
create table if not exists app_listener_plays (listener_id bigint not null references app_listeners(id) on delete cascade, track_id bigint not null references app_tracks(id) on delete cascade, artist_id bigint, plays integer not null default 1, last_at timestamptz not null default now(), primary key (listener_id, track_id));
create index if not exists app_listener_plays_recent_idx on app_listener_plays(listener_id, last_at desc);
alter table app_listener_plays enable row level security;
grant all on app_listener_plays to service_role;
create or replace function app_count_play(p_listener bigint, p_track bigint, p_artist bigint) returns void language sql security definer set search_path = public as $$
  insert into app_listener_plays (listener_id, track_id, artist_id, plays, last_at) values (p_listener, p_track, p_artist, 1, now())
  on conflict (listener_id, track_id) do update set plays = app_listener_plays.plays + 1, last_at = now(), artist_id = excluded.artist_id;
$$;
revoke all on function app_count_play(bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function app_count_play(bigint, bigint, bigint) to service_role;
