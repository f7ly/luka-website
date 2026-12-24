create table if not exists public.app_artist_permits (id bigint generated always as identity primary key, artist_id bigint not null references public.app_artists(id) on delete cascade, ok boolean not null, by_artist boolean not null default false, who text not null default '', note text not null default '', at timestamptz not null default now());
alter table public.app_artist_permits enable row level security;
revoke all on public.app_artist_permits from anon, authenticated;
create index if not exists app_artist_permits_artist on public.app_artist_permits (artist_id, at desc);
