-- A story can carry a drawing (made with the pen), kept as a see-through picture over it. Highlights
-- and the archive, like Instagram: your stories are kept for you after their 24 hours (30 days in the
-- archive, for good once they're in a highlight), and highlights show on your profile.
alter table public.app_stories add column if not exists drawing_path text;
create table if not exists public.app_story_highlights (
  id bigserial primary key,
  account_id bigint not null,
  artist_id bigint,
  title text not null default '',
  cover_story_id bigint references public.app_stories (id) on delete set null,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists app_story_highlights_owner on public.app_story_highlights (account_id, artist_id);
alter table public.app_story_highlights enable row level security;
create table if not exists public.app_story_highlight_items (
  highlight_id bigint not null references public.app_story_highlights (id) on delete cascade,
  story_id bigint not null references public.app_stories (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (highlight_id, story_id)
);
create index if not exists app_story_highlight_items_story on public.app_story_highlight_items (story_id);
alter table public.app_story_highlight_items enable row level security;
grant select, insert, update, delete on public.app_story_highlights, public.app_story_highlight_items to service_role;
grant usage, select on sequence public.app_story_highlights_id_seq to service_role;
