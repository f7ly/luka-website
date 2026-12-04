-- Private values only the server reads (for example the YouTube sign-in used to pull audio).
create table if not exists public.app_private (key text primary key, value text not null default '', updated_at timestamptz not null default now());
alter table public.app_private enable row level security;
revoke all on public.app_private from anon, authenticated;
grant select, insert, update, delete on public.app_private to service_role;
