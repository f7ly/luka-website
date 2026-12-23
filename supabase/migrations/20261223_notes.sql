create table if not exists public.app_notes (account_id bigint primary key references public.app_listeners(id) on delete cascade, body text not null, track_id bigint, audience text not null default 'everyone', created_at timestamptz not null default now(), expires_at timestamptz not null);
alter table public.app_notes enable row level security;
revoke all on public.app_notes from anon, authenticated;
create index if not exists app_notes_expires on public.app_notes (expires_at);
alter table public.app_groups add column if not exists invite_code text;
create unique index if not exists app_groups_invite on public.app_groups (invite_code) where invite_code is not null;
