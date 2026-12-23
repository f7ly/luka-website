-- When to post: for each hour of the week (Riyadh time), how many of the people who follow you or
-- watch you were in Waves then, over the last 8 weeks, each person counted once an hour a day and
-- newer weeks counting more. The hours beside it count a little too, so one busy minute doesn't win.
create or replace function public.app_wave_best_times(p_owner bigint) returns jsonb language sql stable set search_path to 'public' as $$
  with fans as (
    select follower_id id from app_people_follows where followee_id = p_owner
    union select f.listener_id from app_follows f join app_artists a on a.id = f.artist_id and a.account_id = p_owner and a.listener_page = 0
    union select v.account_id from app_wave_views v join app_waves w on w.id = v.wave_id and w.account_id = p_owner where v.account_id is not null and v.created_at > now() - interval '56 days'
  ),
  seen as (
    select distinct v.account_id id, date_trunc('hour', v.created_at at time zone 'Asia/Riyadh') h
    from app_wave_views v where v.account_id in (select id from fans where id <> p_owner) and v.created_at > now() - interval '56 days'
  ),
  raw as (
    select extract(dow from h)::int d, extract(hour from h)::int hr, sum(exp(-extract(epoch from (now() at time zone 'Asia/Riyadh') - h) / 2592000.0)) n, count(distinct id) people from seen group by 1, 2
  ),
  grid as (select d, hr from generate_series(0, 6) d, generate_series(0, 23) hr),
  soft as (
    select g.d, g.hr, coalesce(sum(r.n * case when r.d * 24 + r.hr = g.d * 24 + g.hr then 1 else 0.45 end), 0) score
    from grid g left join raw r on ((r.d * 24 + r.hr) - (g.d * 24 + g.hr) + 168) % 168 in (0, 1, 167) group by 1, 2
  )
  select jsonb_build_object(
    'people', (select count(distinct id) from seen),
    'times', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'hour', hr, 'score', round(score::numeric, 3)) order by d, hr), '[]') from soft where score > 0));
$$;
revoke all on function public.app_wave_best_times(bigint) from public, anon, authenticated;
grant execute on function public.app_wave_best_times(bigint) to service_role;
