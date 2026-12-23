create table if not exists public.app_restricts (account_id bigint not null references public.app_listeners(id) on delete cascade, other_id bigint not null references public.app_listeners(id) on delete cascade, created_at timestamptz not null default now(), primary key (account_id, other_id));
alter table public.app_restricts enable row level security;
revoke all on public.app_restricts from anon, authenticated;
create index if not exists app_restricts_other on public.app_restricts (other_id);
