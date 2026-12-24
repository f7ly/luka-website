-- One number for each post, so trying again never puts the same wave up twice; and when a wave went (back) to the check.
alter table public.app_waves add column if not exists post_key text;
alter table public.app_waves add column if not exists gate_at timestamptz;
create unique index if not exists app_waves_post_key on public.app_waves (account_id, post_key) where post_key is not null;
-- Functions the app's server alone calls.
revoke execute on function public.app_fold(text) from public, anon, authenticated;
revoke execute on function public.app_account_explore() from public, anon, authenticated;
revoke execute on function public.app_wave_explore() from public, anon, authenticated;
grant execute on function public.app_fold(text) to service_role;
grant execute on function public.app_account_explore() to service_role;
grant execute on function public.app_wave_explore() to service_role;
