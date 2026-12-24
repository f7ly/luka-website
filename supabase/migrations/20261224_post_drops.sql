-- A story or wave deleted while it was still going up: its number is kept, so one that reaches the server at the
-- last moment (or after) never shows.
create table if not exists public.app_post_drops (
  account_id bigint not null references public.app_listeners(id) on delete cascade,
  post_key text not null,
  at timestamptz not null default now(),
  primary key (account_id, post_key)
);
alter table public.app_post_drops enable row level security;
revoke all on public.app_post_drops from anon, authenticated;
grant all on public.app_post_drops to service_role;
-- Each story has a number of its own, the same however often the phone tries: it goes up once.
alter table public.app_stories add column if not exists post_key text;
create unique index if not exists app_stories_post_key on public.app_stories (account_id, post_key) where post_key is not null;
