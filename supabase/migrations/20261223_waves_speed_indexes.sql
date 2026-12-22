-- Waves speed: lookups that had no index of their own.
create index if not exists app_wave_saves_wave on public.app_wave_saves (wave_id);
create index if not exists app_wave_likes_account_time on public.app_wave_likes (account_id, created_at desc);
