-- When a song's words were last looked for (song-words.js): once found, or not there, it isn't asked about every few minutes.
alter table public.app_tracks add column if not exists words_at timestamptz;
