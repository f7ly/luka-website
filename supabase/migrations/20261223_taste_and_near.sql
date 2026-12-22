-- What goes with what, and who likes what, worked out ahead of time (hourly) so pages only look it up.

-- Everything someone did with a wave, as one list with how much it says (watching to the end 1, a like 3,
-- a repost 4, a save 4, leaving at once -1).
create or replace view public.app_wave_signals with (security_invoker = true) as
  select account_id, wave_id, created_at, case when done then 1.0 when seconds < 2 then -1.0 when seconds >= 5 then 0.3 else 0 end as weight from public.app_wave_views where account_id is not null
  union all select account_id, wave_id, created_at, 3.0 from public.app_wave_likes
  union all select account_id, wave_id, created_at, 4.0 from public.app_wave_saves
  union all select account_id, wave_id, created_at, 4.0 from public.app_wave_reposts;
revoke all on public.app_wave_signals from anon, authenticated;

-- Waves liked by the same people.
create table if not exists public.app_wave_near (wave_id bigint not null references public.app_waves(id) on delete cascade, near_id bigint not null references public.app_waves(id) on delete cascade, score real not null, primary key (wave_id, near_id));
create index if not exists app_wave_near_other on public.app_wave_near (near_id);
-- An account's taste: people (p7, a9), hashtags and sounds, each with how strong it is now.
create table if not exists public.app_taste (account_id bigint not null references public.app_listeners(id) on delete cascade, kind text not null, key text not null, score real not null, updated_at timestamptz not null default now(), primary key (account_id, kind, key));
-- Accounts whose taste is close.
create table if not exists public.app_taste_near (account_id bigint not null references public.app_listeners(id) on delete cascade, near_id bigint not null references public.app_listeners(id) on delete cascade, score real not null, primary key (account_id, near_id));
create index if not exists app_taste_near_other on public.app_taste_near (near_id);
-- Songs played by the same people.
create table if not exists public.app_track_near (track_id bigint not null references public.app_tracks(id) on delete cascade, near_id bigint not null references public.app_tracks(id) on delete cascade, score real not null, primary key (track_id, near_id));
create index if not exists app_track_near_other on public.app_track_near (near_id);
alter table public.app_wave_near enable row level security;
alter table public.app_taste enable row level security;
alter table public.app_taste_near enable row level security;
alter table public.app_track_near enable row level security;
create index if not exists app_wave_views_when on public.app_wave_views (created_at);

create or replace function public.app_refresh_waves_taste() returns jsonb language plpgsql set search_path = public as $$
declare n_near int; n_taste int; n_people int;
begin
  -- One person's say on one wave: everything they did with it, half as much every 30 days; their last 300 waves.
  create temp table t_say on commit drop as
    select account_id, wave_id, w from (
      select account_id, wave_id, sum(weight * power(0.5, extract(epoch from now() - created_at) / 2592000)) as w,
             row_number() over (partition by account_id order by max(created_at) desc) as n
      from app_wave_signals g where created_at > now() - interval '180 days'
        -- "Refresh your For You feed": what was done before it no longer counts.
        and not exists (select 1 from app_wave_settings o where o.account_id = g.account_id and o.feed_reset_at > g.created_at)
      group by 1, 2) x
    where n <= 300;
  create index on t_say (account_id); create index on t_say (wave_id);
  -- Waves near each other: liked by the same people, held down for ones everybody watches.
  delete from app_wave_near where true;
  insert into app_wave_near (wave_id, near_id, score)
    select a, b, s from (
      select p.a, p.b, (p.s / sqrt(pa.n * pb.n))::real as s, row_number() over (partition by p.a order by p.s / sqrt(pa.n * pb.n) desc) as r
      from (select x.wave_id a, y.wave_id b, sum(least(x.w, y.w)) s, count(*) c from t_say x join t_say y on y.account_id = x.account_id and y.wave_id <> x.wave_id where x.w > 0.5 and y.w > 0.5 group by 1, 2) p
      join (select wave_id, sum(w) n from t_say where w > 0.5 group by 1) pa on pa.wave_id = p.a
      join (select wave_id, sum(w) n from t_say where w > 0.5 group by 1) pb on pb.wave_id = p.b
      where p.c >= 2) z
    where r <= 30 and exists (select 1 from app_waves w where w.id = z.a) and exists (select 1 from app_waves w where w.id = z.b);
  get diagnostics n_near = row_count;
  -- Each account's taste.
  create temp table t_taste on commit drop as
    select account_id, kind, key, sum(w)::real as score from (
      select s.account_id, 'person' as kind, case when v.artist_id is not null then 'a' || v.artist_id else 'p' || v.account_id end as key, s.w from t_say s join app_waves v on v.id = s.wave_id where v.account_id <> s.account_id
      union all select s.account_id, 'sound', v.track_id::text, s.w * 0.7 from t_say s join app_waves v on v.id = s.wave_id where v.track_id is not null
      union all select s.account_id, 'tag', lower(tg), s.w * 0.6 from t_say s join app_waves v on v.id = s.wave_id cross join lateral unnest(coalesce(v.tags, '{}'::text[])) tg) q
    group by 1, 2, 3 having abs(sum(w)) > 0.2;
  delete from app_taste where true;
  insert into app_taste (account_id, kind, key, score)
    select t.account_id, t.kind, t.key, t.score from (select *, row_number() over (partition by account_id, kind order by abs(score) desc) as r from t_taste) t
    where r <= 80 and exists (select 1 from app_listeners l where l.id = t.account_id);
  get diagnostics n_taste = row_count;
  -- People with close taste (the angle between their tastes).
  delete from app_taste_near where true;
  insert into app_taste_near (account_id, near_id, score)
    select a, b, s from (
      select x.account_id a, y.account_id b, (sum(x.score * y.score) / nullif(max(nx.n) * max(ny.n), 0))::real as s,
             row_number() over (partition by x.account_id order by sum(x.score * y.score) / nullif(max(nx.n) * max(ny.n), 0) desc) as r
      from app_taste x join app_taste y on y.kind = x.kind and y.key = x.key and y.account_id <> x.account_id
      join (select account_id, sqrt(sum(score * score)) n from app_taste group by 1) nx on nx.account_id = x.account_id
      join (select account_id, sqrt(sum(score * score)) n from app_taste group by 1) ny on ny.account_id = y.account_id
      group by 1, 2 having count(*) >= 2) z
    where r <= 40 and s > 0.15;
  get diagnostics n_people = row_count;
  return jsonb_build_object('near', n_near, 'taste', n_taste, 'people', n_people);
end $$;

-- Songs played by the same listeners (nightly: it moves slowly).
create or replace function public.app_refresh_track_near() returns integer language plpgsql set search_path = public as $$
declare n int;
begin
  create temp table t_ear on commit drop as
    select listener_id, track_id, ln(1 + plays) * power(0.5, extract(epoch from now() - last_at) / 7776000) as w from (
      select *, row_number() over (partition by listener_id order by last_at desc) as r from app_listener_plays) x where r <= 250;
  create index on t_ear (listener_id);
  delete from app_track_near where true;
  insert into app_track_near (track_id, near_id, score)
    select a, b, s from (
      select p.a, p.b, (p.s / sqrt(pa.n * pb.n))::real as s, row_number() over (partition by p.a order by p.s / sqrt(pa.n * pb.n) desc) as r
      from (select x.track_id a, y.track_id b, sum(least(x.w, y.w)) s, count(*) c from t_ear x join t_ear y on y.listener_id = x.listener_id and y.track_id <> x.track_id group by 1, 2) p
      join (select track_id, sum(w) n from t_ear group by 1) pa on pa.track_id = p.a join (select track_id, sum(w) n from t_ear group by 1) pb on pb.track_id = p.b
      where p.c >= 2) z
    where r <= 40 and exists (select 1 from app_tracks t where t.id = z.a) and exists (select 1 from app_tracks t where t.id = z.b);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.app_refresh_waves_taste() from public, anon, authenticated;
revoke all on function public.app_refresh_track_near() from public, anon, authenticated;
grant execute on function public.app_refresh_waves_taste() to service_role;
grant execute on function public.app_refresh_track_near() to service_role;
