-- A mix two people share: one asks, the other says yes; only then is it made from what both play.
create table if not exists public.app_blends (asker_id bigint not null references public.app_listeners(id) on delete cascade, other_id bigint not null references public.app_listeners(id) on delete cascade, accepted_at timestamptz, created_at timestamptz not null default now(), primary key (asker_id, other_id), check (asker_id <> other_id));
create index if not exists app_blends_other on public.app_blends (other_id);
alter table public.app_blends enable row level security;
