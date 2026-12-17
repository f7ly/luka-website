-- Stories sent to people in Messages (also "send privately" from the share sheet): who may watch it.
create table if not exists public.app_story_recipients (
  story_id bigint not null references public.app_stories(id) on delete cascade,
  account_id bigint not null,
  sent_by bigint not null,
  created_at timestamptz not null default now(),
  primary key (story_id, account_id)
);
create index if not exists app_story_recipients_account on public.app_story_recipients (account_id, created_at desc);
alter table public.app_story_recipients enable row level security;
grant all on public.app_story_recipients to service_role;
