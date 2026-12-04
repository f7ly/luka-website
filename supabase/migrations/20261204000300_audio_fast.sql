-- Audio files with their index at the front (start playing after a few kilobytes).
alter table public.app_tracks add column if not exists audio_fast boolean not null default false;
