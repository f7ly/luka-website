-- Everything goes through the site's server (service_role). The two public roles never touch tables directly.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;

grant execute on function public.luka_username_base(text) to service_role;
revoke execute on function public.luka_username_base(text) from public, anon, authenticated;
alter function public.luka_username_base(text) set search_path = pg_catalog;

-- Same index twice (idx_tickets_created stays).
drop index if exists public.tickets_created_idx;

-- Links between tables without an index: deleting an account or a song had to read whole tables.
create index if not exists app_comments_listener_idx on public.app_comments (listener_id);
create index if not exists app_gifts_item_idx on public.app_gifts (item_id);
create index if not exists app_hidden_tracks_track_idx on public.app_hidden_tracks (track_id);
create index if not exists app_listen_later_track_idx on public.app_listen_later (track_id);
create index if not exists app_listener_plays_track_idx on public.app_listener_plays (track_id);
create index if not exists app_messages_track_idx on public.app_messages (track_id);
create index if not exists app_poll_votes_listener_idx on public.app_poll_votes (listener_id);
create index if not exists app_posts_track_idx on public.app_posts (track_id);
create index if not exists app_presave_users_listener_idx on public.app_presave_users (listener_id);
create index if not exists app_presaves_track_idx on public.app_presaves (track_id);
create index if not exists app_questions_listener_idx on public.app_questions (listener_id);
create index if not exists app_story_highlights_cover_idx on public.app_story_highlights (cover_story_id);
