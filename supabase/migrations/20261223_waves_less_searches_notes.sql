-- Waves: "show me less of this", searches that steer For You, and a few words on a repost.
create table if not exists public.app_wave_less (account_id bigint not null references public.app_listeners(id) on delete cascade, kind text not null check (kind in ('person','sound','tag')), key text not null, label text not null default '', created_at timestamptz not null default now(), primary key (account_id, kind, key));
create table if not exists public.app_wave_searches (account_id bigint not null references public.app_listeners(id) on delete cascade, term text not null, times int not null default 1, last_at timestamptz not null default now(), primary key (account_id, term));
create index if not exists app_wave_searches_recent on public.app_wave_searches (last_at desc);
alter table public.app_wave_reposts add column if not exists note text;
create index if not exists app_wave_comments_wave_time on public.app_wave_comments (wave_id, created_at desc);
alter table public.app_wave_less enable row level security;
alter table public.app_wave_searches enable row level security;
