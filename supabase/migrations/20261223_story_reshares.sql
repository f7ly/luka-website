-- A story you're mentioned in, shared to your own story: which one came from which, so its maker is told and can count them.
create table if not exists public.app_story_reshares (story_id bigint primary key references public.app_stories(id) on delete cascade, from_story bigint references public.app_stories(id) on delete set null, account_id bigint not null references public.app_listeners(id) on delete cascade, created_at timestamptz not null default now());
create index if not exists app_story_reshares_from on public.app_story_reshares (from_story);
create index if not exists app_story_reshares_account on public.app_story_reshares (account_id);
alter table public.app_story_reshares enable row level security;
-- The last 30 days of someone's stories, for the top of their archive.
create or replace function public.app_story_month(p_owner bigint) returns jsonb language sql stable set search_path to 'public' as $$
  with s as (select id, created_at from app_stories where account_id = p_owner and status = 'live' and created_at > now() - interval '30 days'),
  v as (select w.story_id, w.account_id, w.liked, w.reaction from app_story_views w join s on s.id = w.story_id where w.account_id <> p_owner),
  per as (select s.id, count(v.account_id) n from s left join v on v.story_id = s.id group by s.id)
  select jsonb_build_object('stories', (select count(*) from s), 'views', (select count(*) from v), 'people', (select count(distinct account_id) from v),
    'likes', (select count(*) from v where liked or reaction is not null), 'average', coalesce((select round(avg(n), 1) from per), 0),
    'best', (select id from per where n > 0 order by n desc, id desc limit 1),
    'fans', (select coalesce(jsonb_agg(jsonb_build_object('id', account_id, 'n', n) order by n desc), '[]') from (select account_id, count(*) n from v group by 1 order by 2 desc limit 5) f));
$$;
revoke all on function public.app_story_month(bigint) from public, anon, authenticated;
grant execute on function public.app_story_month(bigint) to service_role;
