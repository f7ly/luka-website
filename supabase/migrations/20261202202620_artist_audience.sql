-- Audience shown on an artist's page: YouTube subscribers (channel artists, refreshed on sync)
-- and monthly listeners in the app (phones that played them in the last 28 days).
alter table public.app_artists add column if not exists subscribers bigint not null default 0;
alter table public.app_artists add column if not exists subscribers_at timestamptz;
create table if not exists public.app_plays (
  device_hash text not null,
  artist_id bigint not null references public.app_artists(id) on delete cascade,
  day date not null default current_date,
  primary key (device_hash, artist_id, day)
);
create index if not exists app_plays_artist_day on public.app_plays (artist_id, day);
alter table public.app_plays enable row level security;
revoke all on public.app_plays from anon, authenticated;
create or replace view public.app_artist_listeners with (security_invoker = true) as
  select artist_id, count(distinct device_hash)::int as listeners
  from public.app_plays where day > current_date - 28
  group by artist_id;
revoke all on public.app_artist_listeners from anon, authenticated;
