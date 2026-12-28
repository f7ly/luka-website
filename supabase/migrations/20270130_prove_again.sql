-- An account with no email says it's really them by coming back from Google, Telegram or Discord, without signing out.
alter table public.app_sessions add column if not exists proved_at timestamptz;
alter table public.app_sign_in_tries add column if not exists proving boolean not null default false;
