-- System notifications: what LuKaMusic itself tells an account (a wave taken down and why, a post that failed, a new sign-in, a song found in a clip…). Kept as a kind and its details, so the phone says it in its own language.
create table if not exists public.app_system_notes (
  id bigint generated always as identity primary key,
  account_id bigint not null references public.app_listeners(id) on delete cascade,
  kind text not null, data jsonb not null default '{}'::jsonb, link text, cover text,
  read_at timestamptz, created_at timestamptz not null default now());
create index if not exists app_system_notes_account on public.app_system_notes (account_id, id desc);
create index if not exists app_system_notes_unread on public.app_system_notes (account_id) where read_at is null;
alter table public.app_system_notes enable row level security;
revoke all on public.app_system_notes from anon, authenticated;
grant select, insert, update, delete on public.app_system_notes to service_role;
alter table public.app_alerts add column if not exists note jsonb;
