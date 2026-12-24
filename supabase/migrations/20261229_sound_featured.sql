-- The wave an artist puts first on a trdd's sound page (src/worker/artist-music.js).
create table if not exists public.app_sound_featured (track_id bigint primary key references public.app_tracks(id) on delete cascade, wave_id bigint not null references public.app_waves(id) on delete cascade, created_at timestamptz not null default now());
create index if not exists app_sound_featured_wave on public.app_sound_featured (wave_id);
alter table public.app_sound_featured enable row level security;
revoke all on public.app_sound_featured from anon, authenticated;
grant select, insert, update, delete on public.app_sound_featured to service_role;
