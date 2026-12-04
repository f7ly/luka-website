-- @usernames for listeners and artists (unique, case-insensitive), and listeners following each other.
alter table public.app_listeners add column if not exists username text;
alter table public.app_artists add column if not exists username text;
create unique index if not exists app_listeners_username_key on public.app_listeners (lower(username));
create unique index if not exists app_artists_username_key on public.app_artists (lower(username));
create table if not exists public.app_people_follows (
  follower_id bigint not null references public.app_listeners(id) on delete cascade,
  followee_id bigint not null references public.app_listeners(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index if not exists app_people_follows_followee_idx on public.app_people_follows (followee_id);
alter table public.app_people_follows enable row level security;
grant select, insert, update, delete on public.app_people_follows to service_role;
