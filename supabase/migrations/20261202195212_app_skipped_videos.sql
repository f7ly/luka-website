-- YouTube videos that are never added to the app: live streams and videos YouTube blocks.
create table if not exists public.app_skipped_videos (
  youtube_id text primary key,
  reason text not null default '',
  created_at timestamptz not null default now()
);
alter table public.app_skipped_videos enable row level security;
revoke all on public.app_skipped_videos from anon, authenticated;
