-- An artist's Spotify page: the full list of releases (names, covers, dates) comes from it; the sound
-- of each song is then found on YouTube and pulled like the rest (artists who agreed only).
alter table app_artists add column if not exists spotify_url text not null default '';
alter table app_artists add column if not exists spotify_id text not null default '';
alter table app_artists add column if not exists spotify_synced_at timestamptz;
alter table app_tracks add column if not exists spotify_id text;
alter table app_tracks add column if not exists duration_ms integer;
alter table app_tracks add column if not exists match_tries smallint not null default 0;
create unique index if not exists app_tracks_spotify_idx on app_tracks(spotify_id) where spotify_id is not null;
create index if not exists app_tracks_unmatched_idx on app_tracks(id) where spotify_id is not null and youtube_id = '';
