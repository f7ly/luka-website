-- Likes on a repost, and when "Repost to followers" was offered on a wave (so it's offered less to those who pass on it).
create table if not exists public.app_repost_likes (wave_id bigint not null references public.app_waves(id) on delete cascade, owner_id bigint not null references public.app_listeners(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade, created_at timestamptz not null default now(), primary key (wave_id, owner_id, account_id));
create index if not exists app_repost_likes_owner on public.app_repost_likes (owner_id);
create index if not exists app_repost_likes_account on public.app_repost_likes (account_id);
alter table public.app_repost_likes enable row level security;
create table if not exists public.app_repost_prompts (account_id bigint not null references public.app_listeners(id) on delete cascade, wave_id bigint not null references public.app_waves(id) on delete cascade, took boolean not null default false, shown_at timestamptz not null default now(), primary key (account_id, wave_id));
create index if not exists app_repost_prompts_recent on public.app_repost_prompts (account_id, shown_at desc);
create index if not exists app_repost_prompts_wave on public.app_repost_prompts (wave_id);
alter table public.app_repost_prompts enable row level security;
create index if not exists app_wave_reposts_wave on public.app_wave_reposts (wave_id, created_at desc);
