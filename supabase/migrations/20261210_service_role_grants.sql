-- Tables and functions made by recent migrations came without rights for the server's own key
-- (service_role), so the server was refused on them: stories, rate limits, error and speed panels,
-- usage counts, close friends, comment reports and stickers, sign-in tickets and profile views.
-- The server gets them back (anon and signed-in visitors still get none; row level security stays
-- on), and whatever is made from now on gets them by default.
grant select, insert, update, delete on table
  public.app_action_marks, public.app_active_days, public.app_close_friends, public.app_comment_reports,
  public.app_comment_stickers, public.app_errors, public.app_login_tickets, public.app_metrics,
  public.app_profile_views, public.app_stories, public.app_story_views
to service_role;
grant usage, select, update on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select, update on sequences to service_role;
grant execute on function public.app_studio_sounds(bigint), public.app_studio_stats(bigint), public.app_studio_track_stats(bigint), public.app_usage(), public.app_wave_recent_stats(integer) to service_role;
