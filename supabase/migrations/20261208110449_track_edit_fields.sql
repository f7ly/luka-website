-- Edit track (like SoundCloud): genre, caption, record label, explicit, comments on/off, downloads on/off, scheduled release.
alter table app_tracks add column if not exists genre text not null default '';
alter table app_tracks add column if not exists caption text not null default '';
alter table app_tracks add column if not exists record_label text not null default '';
alter table app_tracks add column if not exists explicit smallint not null default 0;
alter table app_tracks add column if not exists allow_comments smallint not null default 1;
alter table app_tracks add column if not exists allow_downloads smallint not null default 1;
alter table app_tracks add column if not exists publish_at timestamptz;
