-- Security page: backup codes for 2-step verification, and a new email waiting for its code (src/worker/account-security.js).
create table if not exists public.app_backup_codes (account_id bigint not null references public.app_listeners(id) on delete cascade, code_hash text not null, used_at timestamptz, created_at timestamptz not null default now(), primary key (account_id, code_hash));
create table if not exists public.app_email_changes (ticket_hash text primary key, listener_id bigint not null references public.app_listeners(id) on delete cascade, email text not null, expires_at timestamptz not null);
create index if not exists app_email_changes_listener on public.app_email_changes (listener_id);
-- What was right before this ticket was given: the password, or a code from the email.
alter table public.app_login_tickets add column if not exists proof text not null default 'password';
alter table public.app_backup_codes enable row level security;
alter table public.app_email_changes enable row level security;
revoke all on public.app_backup_codes, public.app_email_changes from anon, authenticated;
grant select, insert, update, delete on public.app_backup_codes, public.app_email_changes to service_role;
