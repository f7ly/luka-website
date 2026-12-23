-- Followers are told once when a song an artist adds from LuKa Studio comes out. Songs already there count as told.
alter table public.app_tracks add column if not exists announced boolean not null default true;
create index if not exists app_tracks_coming on public.app_tracks (publish_at) where publish_at is not null;
