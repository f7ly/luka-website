-- The main colour of each cover, for the player's background (filled by the Pull audio workflow).
alter table public.app_tracks add column if not exists color text not null default '';
