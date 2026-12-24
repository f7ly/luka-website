-- Rows of a wave, comment, story or account that's gone for good leave with it, whatever deleted it.
do $$
declare r record; n text;
begin
  for r in select * from (values
    ('app_wave_comments','wave_id','app_waves','cascade'), ('app_wave_likes','wave_id','app_waves','cascade'), ('app_wave_saves','wave_id','app_waves','cascade'),
    ('app_wave_views','wave_id','app_waves','cascade'), ('app_wave_not_interested','wave_id','app_waves','cascade'), ('app_wave_reports','wave_id','app_waves','cascade'),
    ('app_waves','sound_wave_id','app_waves','set null'), ('app_waves','matched_wave_id','app_waves','set null'),
    ('app_wave_comments','parent_id','app_wave_comments','cascade'), ('app_wave_comment_likes','comment_id','app_wave_comments','cascade'),
    ('app_wave_comment_dislikes','comment_id','app_wave_comments','cascade'), ('app_comment_reports','comment_id','app_wave_comments','cascade'),
    ('app_waves','reply_comment_id','app_wave_comments','set null'), ('app_story_reports','story_id','app_stories','cascade'),
    ('app_waves','account_id','app_listeners','cascade'), ('app_wave_comments','account_id','app_listeners','cascade'), ('app_wave_likes','account_id','app_listeners','cascade'),
    ('app_wave_saves','account_id','app_listeners','cascade'), ('app_wave_views','account_id','app_listeners','cascade'), ('app_wave_not_interested','account_id','app_listeners','cascade'),
    ('app_wave_comment_likes','account_id','app_listeners','cascade'), ('app_wave_comment_dislikes','account_id','app_listeners','cascade'), ('app_wave_settings','account_id','app_listeners','cascade'),
    ('app_close_friends','owner_id','app_listeners','cascade'), ('app_close_friends','friend_id','app_listeners','cascade'),
    ('app_profile_views','owner_id','app_listeners','cascade'), ('app_profile_views','viewer_id','app_listeners','cascade'),
    ('app_message_blocks','blocker_id','app_listeners','cascade'), ('app_message_blocks','blocked_id','app_listeners','cascade'),
    ('app_sound_saves','account_id','app_listeners','cascade'), ('app_comment_stickers','account_id','app_listeners','cascade'), ('app_downloads','listener_id','app_listeners','cascade')
  ) t(tab, col, parent, act) loop
    n := r.tab || '_' || r.col || '_fkey';
    if not exists (select 1 from pg_constraint where conname = n and conrelid = ('public.' || r.tab)::regclass) then
      execute format('alter table public.%I add constraint %I foreign key (%I) references public.%I (id) on delete %s not valid', r.tab, n, r.col, r.parent, r.act);
      -- (Old rows with nothing behind them are left as they are; only new ones are held to it.)
      begin execute format('alter table public.%I validate constraint %I', r.tab, n); exception when foreign_key_violation then null; end;
    end if;
  end loop;
end $$;
-- What those need to be quick.
create index if not exists app_wave_comment_dislikes_comment on public.app_wave_comment_dislikes (comment_id);
create index if not exists app_wave_not_interested_wave on public.app_wave_not_interested (wave_id);
create index if not exists app_wave_reports_wave on public.app_wave_reports (wave_id);
create index if not exists app_waves_reply_comment on public.app_waves (reply_comment_id) where reply_comment_id is not null;
create index if not exists app_close_friends_friend on public.app_close_friends (friend_id);
create index if not exists app_profile_views_viewer on public.app_profile_views (viewer_id);
create index if not exists app_message_blocks_blocked on public.app_message_blocks (blocked_id);
create index if not exists app_comment_stickers_account on public.app_comment_stickers (account_id);
-- Six that another one covers whole: they only slowed writing down.
drop index if exists public.app_follows_artist_idx, public.app_people_follows_followee_idx, public.app_wave_likes_wave, public.app_wave_saves_wave, public.app_wave_views_when, public.app_comment_reports_comment;
