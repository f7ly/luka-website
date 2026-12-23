-- Story activity: what each person did on a story (stepped on, went back, left, opened the profile…),
-- one row a person a story, for the maker's numbers; and highlights in the order their maker wants.
create table if not exists public.app_story_steps (
  story_id bigint not null references public.app_stories(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade,
  forward int not null default 0, back int not null default 0, exits int not null default 0, next_person int not null default 0, done int not null default 0, replays int not null default 0,
  profile int not null default 0, link int not null default 0, shares int not null default 0, seconds real not null default 0, last_at timestamptz not null default now(), primary key (story_id, account_id));
create index if not exists app_story_steps_account on public.app_story_steps (account_id);
alter table public.app_story_steps enable row level security;
-- Who has opened a highlight since it last changed (its ring), and how often it's opened.
create table if not exists public.app_highlight_seen (highlight_id bigint not null references public.app_story_highlights(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade, times int not null default 1, seen_at timestamptz not null default now(), primary key (highlight_id, account_id));
create index if not exists app_highlight_seen_account on public.app_highlight_seen (account_id);
alter table public.app_highlight_seen enable row level security;
alter table public.app_story_highlights add column if not exists updated_at timestamptz not null default now();
alter table public.app_story_highlight_items add column if not exists position int;
create index if not exists app_story_views_story_at on public.app_story_views (story_id, created_at desc);
create index if not exists app_messages_story on public.app_messages (story_id) where story_id is not null;

create or replace function public.app_story_stepped(p_account bigint, p_rows jsonb) returns void language sql set search_path to 'public' as $$
  insert into app_story_steps as s (story_id, account_id, forward, back, exits, next_person, done, replays, profile, link, shares, seconds, last_at)
  select (r->>'id')::bigint, p_account, least(coalesce((r->>'forward')::int,0),50), least(coalesce((r->>'back')::int,0),50), least(coalesce((r->>'exits')::int,0),50), least(coalesce((r->>'next')::int,0),50),
         least(coalesce((r->>'done')::int,0),50), least(coalesce((r->>'replays')::int,0),50), least(coalesce((r->>'profile')::int,0),50), least(coalesce((r->>'link')::int,0),50), least(coalesce((r->>'shares')::int,0),50), least(coalesce((r->>'seconds')::real,0),600), now()
  from jsonb_array_elements(p_rows) r
  on conflict (story_id, account_id) do update set forward = s.forward + excluded.forward, back = s.back + excluded.back, exits = s.exits + excluded.exits, next_person = s.next_person + excluded.next_person,
    done = s.done + excluded.done, replays = s.replays + excluded.replays, profile = s.profile + excluded.profile, link = s.link + excluded.link, shares = s.shares + excluded.shares, seconds = s.seconds + excluded.seconds, last_at = now();
$$;
create or replace function public.app_highlight_opened(p_account bigint, p_id bigint) returns void language sql set search_path to 'public' as $$
  insert into app_highlight_seen as h (highlight_id, account_id) values (p_id, p_account) on conflict (highlight_id, account_id) do update set times = h.times + 1, seen_at = now();
$$;
-- One story's numbers for its maker.
create or replace function public.app_story_numbers(p_story bigint, p_owner bigint) returns jsonb language sql stable set search_path to 'public' as $$
  with v as (select * from app_story_views where story_id = p_story and account_id <> p_owner),
  fans as (select follower_id id from app_people_follows where followee_id = p_owner union select f.listener_id from app_follows f join app_artists a on a.id = f.artist_id and a.account_id = p_owner and a.listener_page = 0),
  st as (select coalesce(sum(forward),0) forward, coalesce(sum(back),0) back, coalesce(sum(exits),0) exits, coalesce(sum(next_person),0) nexts, coalesce(sum(done),0) done, coalesce(sum(replays),0) replays, coalesce(sum(profile),0) profile, coalesce(sum(link),0) link, coalesce(sum(shares),0) shares, count(*) people, coalesce(sum(seconds),0) seconds from app_story_steps where story_id = p_story and account_id <> p_owner)
  select jsonb_build_object(
    'views', (select count(*) from v), 'likes', (select count(*) from v where liked), 'reactions', (select count(*) from v where reaction is not null),
    'followers', (select count(*) from v where account_id in (select id from fans)),
    'replies', (select count(*) from app_messages m where m.story_id = p_story and m.to_id = p_owner and coalesce(m.story_note, '') <> 'share'),
    'sent', (select count(*) from app_messages m where m.story_id = p_story and m.story_note = 'share' and m.from_id <> p_owner),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object('at', h, 'n', n) order by h), '[]') from (select date_trunc('hour', created_at) h, count(*) n from v group by 1) x),
    'steps', (select to_jsonb(st) from st));
$$;
revoke all on function public.app_story_stepped(bigint, jsonb), public.app_highlight_opened(bigint, bigint), public.app_story_numbers(bigint, bigint) from public, anon, authenticated;
grant execute on function public.app_story_stepped(bigint, jsonb), public.app_highlight_opened(bigint, bigint), public.app_story_numbers(bigint, bigint) to service_role;
