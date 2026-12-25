-- Signing in with Telegram: whose account each Telegram person has here, and the tries on their way (kept for minutes).
create table if not exists public.app_telegram (
  sub text primary key,
  listener_id bigint not null unique references public.app_listeners(id) on delete cascade,
  created_at timestamptz not null default now());
create table if not exists public.app_telegram_tries (
  state_hash text primary key,
  ticket_hash text not null unique,
  nonce text not null,
  verifier text not null,
  web boolean not null default false,
  lang text not null default 'en',
  used boolean not null default false,
  pass_hash text,
  sub text,
  name text,
  username text,
  expires_at timestamptz not null);
create index if not exists app_telegram_tries_old on public.app_telegram_tries (expires_at);
alter table public.app_telegram enable row level security;
alter table public.app_telegram_tries enable row level security;
revoke all on public.app_telegram, public.app_telegram_tries from public, anon, authenticated;
grant select, insert, update, delete on public.app_telegram, public.app_telegram_tries to service_role;
notify pgrst, 'reload schema';
