alter table app_waves add column if not exists edits jsonb not null default '{}'::jsonb;
