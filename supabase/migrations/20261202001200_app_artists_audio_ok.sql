-- Audio files are pulled only for artists who agreed (their own channel or written OK).
alter table public.app_artists add column if not exists audio_ok smallint not null default 0;
