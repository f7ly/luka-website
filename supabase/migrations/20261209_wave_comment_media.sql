alter table app_wave_comments add column if not exists media_kind text;
alter table app_wave_comments add column if not exists media_path text;
alter table app_wave_comments add column if not exists media_w int;
alter table app_wave_comments add column if not exists media_h int;
alter table app_wave_comments add column if not exists media_seconds real;
create table if not exists app_comment_stickers (
  id bigserial primary key, account_id bigint not null, path text not null, width int, height int,
  created_at timestamptz not null default now()
);
create index if not exists app_comment_stickers_account on app_comment_stickers (account_id, created_at desc);
alter table app_comment_stickers enable row level security;
create table if not exists app_comment_reports (
  id bigserial primary key, comment_id bigint not null, reporter_id bigint not null, reason text,
  created_at timestamptz not null default now()
);
alter table app_comment_reports enable row level security;
