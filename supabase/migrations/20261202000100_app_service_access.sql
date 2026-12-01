-- The Worker reaches the app tables with the service role; new projects do not grant it by default.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_listeners, public.app_sessions, public.app_likes, public.app_playlists, public.app_playlist_items, public.app_push_tokens, public.app_artists, public.app_tracks TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
