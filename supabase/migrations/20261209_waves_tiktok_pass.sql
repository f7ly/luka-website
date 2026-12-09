alter table app_alerts add column if not exists link text;
alter table app_wave_comments add column if not exists pinned_at timestamptz;
alter table app_waves add column if not exists pinned_at timestamptz;
