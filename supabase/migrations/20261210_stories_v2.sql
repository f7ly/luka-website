-- Stories, the Instagram way: text and stickers on top (polls, questions, mentions, links), close
-- friends only, replies by choice, hearts and quick reactions, votes, muting someone's stories,
-- hiding yours from people, and reports.
alter table public.app_stories add column if not exists overlays jsonb not null default '[]'::jsonb;
alter table public.app_stories add column if not exists stickers jsonb not null default '[]'::jsonb;
alter table public.app_stories add column if not exists audience text not null default 'everyone';
alter table public.app_stories add column if not exists video_muted boolean not null default false;
alter table public.app_stories add column if not exists allow_replies boolean not null default true;

alter table public.app_story_views add column if not exists liked boolean not null default false;
alter table public.app_story_views add column if not exists reaction text;

create table if not exists public.app_story_votes (
  story_id bigint not null references public.app_stories (id) on delete cascade,
  account_id bigint not null,
  sticker smallint not null default 0,
  option smallint not null,
  created_at timestamptz not null default now(),
  primary key (story_id, account_id, sticker)
);
create table if not exists public.app_story_mutes (
  account_id bigint not null,
  owner_key text not null,
  created_at timestamptz not null default now(),
  primary key (account_id, owner_key)
);
create table if not exists public.app_story_hidden (
  owner_id bigint not null,
  viewer_id bigint not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, viewer_id)
);
create table if not exists public.app_story_reports (
  id bigserial primary key,
  story_id bigint not null,
  reporter_id bigint not null,
  reason text not null default 'other',
  created_at timestamptz not null default now()
);
alter table public.app_story_votes enable row level security;
alter table public.app_story_mutes enable row level security;
alter table public.app_story_hidden enable row level security;
alter table public.app_story_reports enable row level security;
grant select, insert, update, delete on public.app_story_votes, public.app_story_mutes, public.app_story_hidden, public.app_story_reports to service_role;
grant usage, select, update on all sequences in schema public to service_role;

-- Who can reply to your stories: everyone, people you follow, or no one.
alter table public.app_wave_settings add column if not exists story_replies text not null default 'everyone';
