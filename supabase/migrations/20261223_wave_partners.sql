-- A wave shared by up to four people: the maker invites, each one accepts, and it shows on all their profiles.
create table if not exists public.app_wave_partners (wave_id bigint not null references public.app_waves(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade, joined boolean not null default false, created_at timestamptz not null default now(), primary key (wave_id, account_id));
create index if not exists app_wave_partners_account on public.app_wave_partners (account_id, created_at desc);
alter table public.app_wave_partners enable row level security;
