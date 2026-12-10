-- Stories, like Instagram: a photo or a video (with a song if you like) that stays 24 hours, from a
-- person or an artist page, and who saw each one (only its owner sees that list).
create table if not exists public.app_stories (
  id bigserial primary key,
  account_id bigint not null,
  artist_id bigint,
  kind text not null check (kind in ('photo', 'video')),
  media_path text not null,
  poster_path text,
  duration real not null default 0,
  track_id bigint,
  sound_start real not null default 0,
  caption text not null default '',
  status text not null default 'live',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index if not exists app_stories_account on public.app_stories (account_id, created_at desc);
create index if not exists app_stories_artist on public.app_stories (artist_id, created_at desc);
create index if not exists app_stories_expires on public.app_stories (expires_at);
alter table public.app_stories enable row level security;

create table if not exists public.app_story_views (
  story_id bigint not null references public.app_stories (id) on delete cascade,
  account_id bigint not null,
  created_at timestamptz not null default now(),
  primary key (story_id, account_id)
);
create index if not exists app_story_views_account on public.app_story_views (account_id);
alter table public.app_story_views enable row level security;
