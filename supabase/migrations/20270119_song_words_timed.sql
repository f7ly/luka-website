-- Whether a song's words have times (three or more, as the app needs them to move with the song): the song of the day is picked from these first.
alter table public.app_tracks add column if not exists words_timed boolean generated always as (coalesce(regexp_count(lyrics, '\[\d{1,2}:\d{2}([.:]\d{1,3})?\]'), 0) >= 3) stored;
create index if not exists app_tracks_words_timed_idx on public.app_tracks (id) where words_timed;
notify pgrst, 'reload schema';
