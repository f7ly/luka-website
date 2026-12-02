-- Artists a listener follows.
create table if not exists public.app_follows (
  listener_id bigint not null references public.app_listeners(id) on delete cascade,
  artist_id bigint not null references public.app_artists(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (listener_id, artist_id)
);
alter table public.app_follows enable row level security;
revoke all on public.app_follows from anon, authenticated;
