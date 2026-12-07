-- The artist on Apple Music and Deezer (their catalogue comes from there when Spotify can't answer).
alter table app_artists add column if not exists apple_id text not null default '';
alter table app_artists add column if not exists deezer_id text not null default '';
