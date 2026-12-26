-- Every like and every song in a playlist belongs to a song that is there: checked for the old rows too (none was left behind).
alter table public.app_likes validate constraint app_likes_track_fkey;
alter table public.app_playlist_items validate constraint app_playlist_items_track_fkey;
