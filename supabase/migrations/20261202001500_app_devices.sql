-- Which accounts were used on which phone, for "Who's listening?". The phone keeps a random
-- secret id; only its hash is stored here.
create table if not exists public.app_devices (
  device_hash text not null,
  listener_id bigint not null references public.app_listeners(id) on delete cascade,
  last_seen timestamptz not null default now(),
  primary key (device_hash, listener_id)
);
alter table public.app_devices enable row level security;
revoke all on public.app_devices from anon, authenticated;
