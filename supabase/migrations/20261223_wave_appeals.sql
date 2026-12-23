create table if not exists public.app_wave_appeals (wave_id bigint primary key references public.app_waves(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade, words text not null default '', state text not null default 'waiting', created_at timestamptz not null default now(), decided_at timestamptz);
alter table public.app_wave_appeals enable row level security;
revoke all on public.app_wave_appeals from anon, authenticated;
create index if not exists app_wave_appeals_waiting on public.app_wave_appeals (created_at) where state = 'waiting';
create index if not exists app_wave_appeals_account on public.app_wave_appeals (account_id);
