-- Cover checker: each YouTube cover is looked at once, its black bars cut off and its real shape saved.
alter table public.app_tracks add column if not exists cover_checked boolean not null default false;
