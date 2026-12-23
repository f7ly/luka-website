-- Real numbers: a wave's likes, comments, saves, shares and views are counted by the database itself from
-- the rows behind them, in the same step as the row. Nothing else can change them.
-- A view counts when someone other than the maker watched a second or more (or to the end), at most once
-- every 30 minutes and 10 a day for one person, and not from a phone already watching it as two other accounts.
alter table public.app_wave_views add column if not exists counted boolean not null default false;
create index if not exists app_wave_views_person on public.app_wave_views (wave_id, account_id, created_at desc);
create index if not exists app_wave_views_device on public.app_wave_views (wave_id, device, created_at desc) where device is not null;
create table if not exists public.app_wave_shares (id bigint generated always as identity primary key, wave_id bigint not null references public.app_waves (id) on delete cascade, account_id bigint, device text, created_at timestamptz not null default now());
alter table public.app_wave_shares enable row level security;
grant select, insert, update, delete on public.app_wave_shares to service_role;
create index if not exists app_wave_shares_wave on public.app_wave_shares (wave_id);
create table if not exists public.app_count_fixes (id bigint generated always as identity primary key, wave_id bigint not null, field text not null, was int, now_is int, at timestamptz not null default now());
alter table public.app_count_fixes enable row level security;
grant select, insert, update, delete on public.app_count_fixes to service_role;

create or replace function public.app_view_judge() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  new.counted := (coalesce(new.seconds, 0) >= 1 or coalesce(new.done, false))
    and (new.account_id is not null or new.device is not null)
    and not exists (select 1 from app_waves w where w.id = new.wave_id and w.account_id = new.account_id)
    and not exists (select 1 from app_wave_views v where v.wave_id = new.wave_id and v.counted and v.created_at > new.created_at - interval '30 minutes' and v.created_at <= new.created_at
      and ((new.account_id is not null and v.account_id = new.account_id) or (new.account_id is null and v.account_id is null and v.device = new.device)))
    and (select count(*) from app_wave_views v where v.wave_id = new.wave_id and v.counted and v.created_at > new.created_at - interval '1 day'
      and ((new.account_id is not null and v.account_id = new.account_id) or (new.account_id is null and v.account_id is null and v.device = new.device))) < 10
    and (new.device is null or (select count(distinct v.account_id) from app_wave_views v where v.wave_id = new.wave_id and v.device = new.device and v.counted and v.account_id is distinct from new.account_id and v.created_at > new.created_at - interval '1 day') < 2);
  return new;
end $$;
create or replace function public.app_view_count() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' and new.counted then update app_waves set views = views + 1, completes = completes + (coalesce(new.done, false))::int, watch_seconds = watch_seconds + coalesce(new.seconds, 0) where id = new.wave_id;
  elsif tg_op = 'DELETE' and old.counted then update app_waves set views = greatest(0, views - 1), completes = greatest(0, completes - (coalesce(old.done, false))::int), watch_seconds = greatest(0, watch_seconds - coalesce(old.seconds, 0)) where id = old.wave_id; end if;
  return null;
end $$;
create or replace function public.app_row_count() returns trigger language plpgsql security definer set search_path to 'public' as $$
-- tg_argv: the table that holds the number, the column of it, the column pointing there
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  execute format('update %I set %I = greatest(0, coalesce(%I, 0) + $1) where id = $2', tg_argv[0], tg_argv[1], tg_argv[1]) using case when tg_op = 'DELETE' then -1 else 1 end, (r->>tg_argv[2])::bigint;
  return null;
end $$;
-- The old way of counting (from the server) no longer does anything.
create or replace function public.app_wave_bump(p_wave bigint, p_field text, p_delta real) returns void language sql security definer set search_path to 'public' as $$ select $$;
create or replace function public.app_wave_comment_bump(p_comment bigint, p_delta integer) returns void language sql security definer set search_path to 'public' as $$ select $$;
create or replace function public.app_wave_comment_dislike_bump(p_comment bigint, p_delta integer) returns void language sql security definer set search_path to 'public' as $$ select $$;

drop trigger if exists view_judge on public.app_wave_views; create trigger view_judge before insert on public.app_wave_views for each row execute function app_view_judge();
drop trigger if exists view_count on public.app_wave_views; create trigger view_count after insert or delete on public.app_wave_views for each row execute function app_view_count();
drop trigger if exists count_likes on public.app_wave_likes; create trigger count_likes after insert or delete on public.app_wave_likes for each row execute function app_row_count('app_waves', 'likes', 'wave_id');
drop trigger if exists count_saves on public.app_wave_saves; create trigger count_saves after insert or delete on public.app_wave_saves for each row execute function app_row_count('app_waves', 'saves', 'wave_id');
drop trigger if exists count_comments on public.app_wave_comments; create trigger count_comments after insert or delete on public.app_wave_comments for each row execute function app_row_count('app_waves', 'comments', 'wave_id');
drop trigger if exists count_shares on public.app_wave_shares; create trigger count_shares after insert or delete on public.app_wave_shares for each row execute function app_row_count('app_waves', 'shares', 'wave_id');
drop trigger if exists count_comment_likes on public.app_wave_comment_likes; create trigger count_comment_likes after insert or delete on public.app_wave_comment_likes for each row execute function app_row_count('app_wave_comments', 'likes', 'comment_id');
drop trigger if exists count_comment_dislikes on public.app_wave_comment_dislikes; create trigger count_comment_dislikes after insert or delete on public.app_wave_comment_dislikes for each row execute function app_row_count('app_wave_comments', 'dislikes', 'comment_id');

-- The checker: counts everything again from the rows, puts right what differs and writes down what it found.
create or replace function public.app_counts_check(p_days int default null) returns int language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  with real_ as (
    select w.id, w.views, w.likes, w.comments, w.saves, w.shares,
      (select count(*)::int from app_wave_views v where v.wave_id = w.id and v.counted) rv, (select count(*)::int from app_wave_likes x where x.wave_id = w.id) rl,
      (select count(*)::int from app_wave_comments x where x.wave_id = w.id) rc, (select count(*)::int from app_wave_saves x where x.wave_id = w.id) rs, (select count(*)::int from app_wave_shares x where x.wave_id = w.id) rh
    from app_waves w where p_days is null or w.created_at > now() - make_interval(days => p_days) for update),
  off_ as (select r.id, x.field, x.was, x.now_is from real_ r, lateral (values ('views', r.views, r.rv), ('likes', r.likes, r.rl), ('comments', r.comments, r.rc), ('saves', r.saves, r.rs), ('shares', r.shares, r.rh)) x(field, was, now_is) where x.was is distinct from x.now_is),
  noted as (insert into app_count_fixes (wave_id, field, was, now_is) select id, field, was, now_is from off_ returning 1),
  put as (update app_waves w set views = r.rv, likes = r.rl, comments = r.rc, saves = r.rs, shares = r.rh from real_ r where w.id = r.id and exists (select 1 from off_ o where o.id = w.id) returning 1)
  select count(*) into n from noted;
  update app_wave_comments c set likes = x.l, dislikes = x.d from (select c2.id, (select count(*)::int from app_wave_comment_likes a where a.comment_id = c2.id) l, (select count(*)::int from app_wave_comment_dislikes a where a.comment_id = c2.id) d from app_wave_comments c2) x
    where c.id = x.id and (coalesce(c.likes, 0), coalesce(c.dislikes, 0)) is distinct from (x.l, x.d);
  return n;
end $$;
revoke all on function public.app_counts_check(int), public.app_view_judge(), public.app_view_count(), public.app_row_count() from public, anon, authenticated;
grant execute on function public.app_counts_check(int) to service_role;

-- What's there already, judged by the same rules (oldest first).
do $$ declare v record; ok boolean; begin
  for v in select x.*, w.account_id own from app_wave_views x join app_waves w on w.id = x.wave_id order by x.created_at, x.id loop
    ok := (coalesce(v.seconds, 0) >= 1 or coalesce(v.done, false)) and v.own is distinct from v.account_id and not exists (select 1 from app_wave_views p where p.wave_id = v.wave_id and p.counted and p.id <> v.id and p.created_at > v.created_at - interval '30 minutes' and p.created_at <= v.created_at
      and ((v.account_id is not null and p.account_id = v.account_id) or (v.account_id is null and p.account_id is null and p.device = v.device)));
    if ok then update app_wave_views set counted = true where id = v.id; end if;
  end loop;
end $$;
insert into app_wave_shares (wave_id, created_at) select w.id, w.created_at from app_waves w, generate_series(1, w.shares) where not exists (select 1 from app_wave_shares s where s.wave_id = w.id);
update app_waves w set completes = coalesce(x.c, 0), watch_seconds = coalesce(x.s, 0) from (select w2.id, (select count(*) from app_wave_views v where v.wave_id = w2.id and v.counted and v.done) c, (select sum(v.seconds) from app_wave_views v where v.wave_id = w2.id and v.counted) s from app_waves w2) x where x.id = w.id;
-- Analytics read only the views that count.
create or replace view public.app_wave_watches with (security_invoker = true) as select * from public.app_wave_views where counted;
revoke all on public.app_wave_watches from anon, authenticated; grant select on public.app_wave_watches to service_role;
do $$ declare f record; begin
  for f in select pg_get_functiondef(p.oid) d from pg_proc p join pg_namespace n on n.oid = pronamespace where nspname = 'public' and proname in ('app_wave_recent_stats', 'app_wave_insights', 'app_waves_overview', 'app_wave_algo_stats', 'app_wave_best_times') loop
    execute replace(f.d, 'app_wave_views', 'app_wave_watches');
  end loop;
end $$;
select app_counts_check(null);
