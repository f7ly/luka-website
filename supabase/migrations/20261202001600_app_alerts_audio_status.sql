-- Alerts the app shows itself (it checks this list and shows them as notifications on the phone).
create table if not exists public.app_alerts (
  id bigserial primary key,
  title text not null default 'LuKaMusic',
  body text not null,
  item_id bigint,
  created_at timestamptz not null default now()
);
create unique index if not exists app_alerts_item_once on public.app_alerts (item_id) where item_id is not null;
alter table public.app_alerts enable row level security;
revoke all on public.app_alerts from anon, authenticated;
-- Audio pulling: failed tries and why, and artists to pull first.
alter table public.app_tracks add column if not exists audio_tries smallint not null default 0;
alter table public.app_tracks add column if not exists audio_error text not null default '';
alter table public.app_artists add column if not exists audio_priority timestamptz;
