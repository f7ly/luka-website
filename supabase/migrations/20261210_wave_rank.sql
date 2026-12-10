-- For You candidates: what each wave did in the last hours (views, finished, seconds watched),
-- read once an hour by the Worker to rank waves ahead of time.
create index if not exists app_wave_views_created on public.app_wave_views (created_at desc);

create or replace function public.app_wave_recent_stats(p_hours int default 24)
returns table (wave_id bigint, views bigint, finished bigint, seconds double precision)
language sql stable security definer set search_path = public as $$
  select v.wave_id, count(*), count(*) filter (where v.done), coalesce(sum(v.seconds), 0)::double precision
  from app_wave_views v
  where v.created_at >= now() - make_interval(hours => greatest(1, least(p_hours, 720)))
  group by v.wave_id
$$;

revoke all on function public.app_wave_recent_stats(int) from public, anon, authenticated;
