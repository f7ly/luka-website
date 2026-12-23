-- Streaks: days in a row (Riyadh time) on which both people wrote to each other. Today counts once both have.
create or replace function public.app_streaks(p_me bigint, p_people bigint[] default null) returns table (person bigint, days int, today boolean, mine_today boolean) language sql stable set search_path to 'public' as $$
  with said as (
    select case when from_id = p_me then to_id else from_id end person, from_id = p_me mine, (created_at at time zone 'Asia/Riyadh')::date d
    from app_messages where (from_id = p_me or to_id = p_me) and created_at > now() - interval '400 days' and (p_people is null or (case when from_id = p_me then to_id else from_id end) = any (p_people))
    group by 1, 2, 3),
  both_ as (select person, d from said group by person, d having count(*) = 2),
  runs as (select person, d, d - (row_number() over (partition by person order by d))::int g from both_),
  last_ as (select person, max(d) d, count(*)::int n from runs group by person, g),
  now_ as (select (now() at time zone 'Asia/Riyadh')::date t)
  select l.person, l.n, l.d = t, exists (select 1 from said s where s.person = l.person and s.mine and s.d = t) from last_ l, now_ where l.d >= t - 1;
$$;
create or replace function public.app_streaks_ending() returns table (account bigint, person bigint, days int) language sql stable set search_path to 'public' as $$
  select a.id, s.person, s.days from (select distinct from_id id from app_messages where created_at > now() - interval '48 hours') a, lateral app_streaks(a.id) s where s.days >= 3 and not s.today and not s.mine_today;
$$;
revoke all on function public.app_streaks(bigint, bigint[]), public.app_streaks_ending() from public, anon, authenticated;
grant execute on function public.app_streaks(bigint, bigint[]), public.app_streaks_ending() to service_role;
