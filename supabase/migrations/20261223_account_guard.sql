-- New accounts wait here until their email is proven with a code: nobody can open an account on someone else's email.
create table if not exists public.app_signups (ticket_hash text primary key, email text not null, name text, username text, password_hash text not null, expires_at timestamptz not null, created_at timestamptz not null default now());
create index if not exists app_signups_expiry on public.app_signups (expires_at);
-- What happens around signing in: wrong tries, locks, new sessions, password changes. Addresses are kept only as a hash.
create table if not exists public.app_security_log (id bigint generated always as identity primary key, kind text not null, account_id bigint references public.app_listeners(id) on delete cascade, ip_hash text, place text, created_at timestamptz not null default now());
create index if not exists app_security_log_time on public.app_security_log (created_at desc);
create index if not exists app_security_log_account on public.app_security_log (account_id, created_at desc);
create index if not exists app_security_log_ip on public.app_security_log (ip_hash, kind, created_at desc);
alter table public.app_signups enable row level security; alter table public.app_security_log enable row level security;
revoke all on public.app_signups, public.app_security_log from anon, authenticated;
grant select, insert, update, delete on public.app_signups, public.app_security_log to service_role;
-- How and where a session was opened (a code just used allows a forgotten password to be set again).
alter table public.app_sessions add column if not exists made_by text, add column if not exists place text, add column if not exists phone text;
