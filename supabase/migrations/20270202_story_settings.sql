-- Story settings: whether people mentioned in a story may add it to theirs, whether it may be sent in Messages, and whether
-- stories are kept in the archive (each one remembers what was chosen when it went up). Everything stays as it was until changed.
alter table public.app_wave_settings add column if not exists story_reshare boolean not null default true, add column if not exists story_send_on boolean not null default true, add column if not exists story_archive boolean not null default true;
alter table public.app_stories add column if not exists kept boolean not null default true;
