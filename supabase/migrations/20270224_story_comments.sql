-- What people say under a story, and the ones reported. The server's only.
create table if not exists public.app_story_comments (
  id bigint generated always as identity primary key,
  story_id bigint not null references public.app_stories (id) on delete cascade,
  account_id bigint not null references public.app_listeners (id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 500),
  parent_id bigint references public.app_story_comments (id) on delete cascade,
  hidden boolean not null default false,
  edited_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists app_story_comments_story on public.app_story_comments (story_id, id desc);
create index if not exists app_story_comments_account on public.app_story_comments (account_id);
create index if not exists app_story_comments_parent on public.app_story_comments (parent_id) where parent_id is not null;

create table if not exists public.app_story_comment_reports (
  comment_id bigint not null references public.app_story_comments (id) on delete cascade,
  reporter_id bigint not null references public.app_listeners (id) on delete cascade,
  reason text not null default 'other' check (length(reason) <= 40), created_at timestamptz not null default now(),
  primary key (comment_id, reporter_id)
);
create index if not exists app_story_comment_reports_reporter on public.app_story_comment_reports (reporter_id);

alter table public.app_story_comments enable row level security;
alter table public.app_story_comment_reports enable row level security;
revoke all on public.app_story_comments, public.app_story_comment_reports from anon, authenticated;
grant select, insert, update, delete on public.app_story_comments, public.app_story_comment_reports to service_role;
