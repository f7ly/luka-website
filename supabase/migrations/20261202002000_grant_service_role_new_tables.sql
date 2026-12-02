-- The server (service role) must be able to read and write the newer app tables.
grant select, insert, update, delete on public.app_devices, public.app_alerts, public.app_follows, public.app_plays, public.app_skipped_videos to service_role;
grant select on public.app_artist_listeners to service_role;
grant usage, select on all sequences in schema public to service_role;
