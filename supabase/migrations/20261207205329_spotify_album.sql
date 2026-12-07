alter table app_tracks add column if not exists spotify_album text;
create index if not exists app_tracks_spotify_album_idx on app_tracks(artist_id, spotify_album) where spotify_album is not null;
