-- The bell on someone's profile: who wants to hear when that account posts a new wave.
create table if not exists public.app_wave_bells (
  account_id bigint not null references public.app_listeners(id) on delete cascade,
  owner_id bigint not null references public.app_listeners(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (account_id, owner_id),
  check (account_id <> owner_id)
);
alter table public.app_wave_bells enable row level security;
revoke all on public.app_wave_bells from anon, authenticated;
grant select, insert, update, delete on public.app_wave_bells to service_role;
create index if not exists app_wave_bells_owner on public.app_wave_bells (owner_id);
