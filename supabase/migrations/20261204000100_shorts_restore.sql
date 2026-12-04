-- Upright videos are not all Shorts: everything hidden as a Short comes back, and only videos
-- YouTube itself serves as Shorts are taken out again (checked one by one, see check-shorts.yml).
drop trigger if exists app_tracks_hide_shorts on public.app_tracks;
drop function if exists public.app_hide_shorts();
alter table public.app_tracks add column if not exists short_checked boolean not null default false;
update public.app_tracks t set published = 1
  where t.youtube_id in (select youtube_id from public.app_skipped_videos where reason = 'short');
delete from public.app_skipped_videos where reason = 'short';
