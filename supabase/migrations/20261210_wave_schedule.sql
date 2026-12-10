-- Scheduled waves: posted by the server at the chosen time (status 'scheduled' until then).
alter table public.app_waves add column if not exists publish_at timestamptz;
create index if not exists app_waves_scheduled on public.app_waves (publish_at) where status = 'scheduled';
