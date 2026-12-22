-- Waves: playlists on a profile, polls and tagged people on a wave, hashtags you follow.
create table if not exists public.app_wave_playlists (id bigserial primary key, account_id bigint not null references public.app_listeners(id) on delete cascade, artist_id bigint, name text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists app_wave_playlists_owner on public.app_wave_playlists (account_id, updated_at desc);
create table if not exists public.app_wave_playlist_items (playlist_id bigint not null references public.app_wave_playlists(id) on delete cascade, wave_id bigint not null references public.app_waves(id) on delete cascade, pos int not null default 0, added_at timestamptz not null default now(), primary key (playlist_id, wave_id));
create unique index if not exists app_wave_playlist_items_one on public.app_wave_playlist_items (wave_id);
create table if not exists public.app_wave_votes (wave_id bigint not null references public.app_waves(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade, option smallint not null, created_at timestamptz not null default now(), primary key (wave_id, account_id));
create table if not exists public.app_tag_follows (account_id bigint not null references public.app_listeners(id) on delete cascade, tag text not null, created_at timestamptz not null default now(), primary key (account_id, tag));
create index if not exists app_tag_follows_tag on public.app_tag_follows (tag);
alter table public.app_waves add column if not exists poll jsonb;
alter table public.app_waves add column if not exists people bigint[];
create index if not exists app_waves_people on public.app_waves using gin (people) where people is not null;
alter table public.app_wave_playlists enable row level security;
alter table public.app_wave_playlist_items enable row level security;
alter table public.app_wave_votes enable row level security;
alter table public.app_tag_follows enable row level security;
