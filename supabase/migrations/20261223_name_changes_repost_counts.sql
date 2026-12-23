-- When a name and @username were last changed (a name once in 7 days, a @username once in 30).
alter table public.app_listeners add column if not exists name_at timestamptz, add column if not exists username_at timestamptz;
-- How many reposted each of these waves.
create or replace function public.app_repost_counts(p_ids bigint[]) returns table(wave_id bigint, n bigint) language sql stable set search_path = public as $$
  select r.wave_id::bigint, count(*) from app_wave_reposts r where r.wave_id = any(p_ids) group by r.wave_id
$$;
revoke all on function public.app_repost_counts(bigint[]) from public, anon, authenticated;
grant execute on function public.app_repost_counts(bigint[]) to service_role;
