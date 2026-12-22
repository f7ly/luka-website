-- Waves challenges: an artist sets one on a hashtag (what to make, a prize, a sound, until when).
create index if not exists app_wave_votes_account on public.app_wave_votes (account_id);
create table if not exists public.app_tag_challenges (id bigserial primary key, tag text not null, account_id bigint not null references public.app_listeners(id) on delete cascade, artist_id bigint, title text not null, about text not null default '', prize text not null default '', track_id bigint, starts_at timestamptz not null default now(), ends_at timestamptz not null, stopped boolean not null default false, created_at timestamptz not null default now());
create index if not exists app_tag_challenges_tag on public.app_tag_challenges (tag, ends_at desc);
create index if not exists app_tag_challenges_ends on public.app_tag_challenges (ends_at desc);
create index if not exists app_tag_challenges_account on public.app_tag_challenges (account_id);
alter table public.app_tag_challenges enable row level security;
