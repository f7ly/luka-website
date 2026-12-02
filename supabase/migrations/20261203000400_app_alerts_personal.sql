-- Alerts for one listener only (a reply to their support ticket), next to the ones for everyone.
alter table public.app_alerts add column if not exists listener_id bigint references public.app_listeners(id) on delete cascade;
alter table public.app_alerts add column if not exists ticket_id bigint;
create index if not exists app_alerts_listener_idx on public.app_alerts (listener_id, id) where listener_id is not null;
