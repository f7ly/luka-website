-- App usage for LuKa Studio: which signed-in phones opened the app each day (one row per phone per
-- day; the phone's id is already a hash), to count active people, new accounts and who comes back.
create table if not exists public.app_active_days (
  day date not null default current_date,
  device_hash text not null,
  listener_id bigint,
  primary key (day, device_hash)
);
create index if not exists app_active_days_device on public.app_active_days (device_hash, day);
alter table public.app_active_days enable row level security;

create or replace function public.app_usage()
returns json language sql stable security definer set search_path = public as $$
  with days as (select (current_date - g)::date as d from generate_series(0, 29) g),
  a as (select day, device_hash from app_active_days where day >= current_date - 37),
  firsts as (select device_hash, min(day) as first_day from app_active_days group by device_hash),
  cohort as (select f.device_hash, f.first_day from firsts f where f.first_day between current_date - 30 and current_date - 1)
  select json_build_object(
    'today', (select count(*) from a where day = current_date),
    'week', (select count(distinct device_hash) from a where day > current_date - 7),
    'month', (select count(distinct device_hash) from a where day > current_date - 30),
    'newAccounts', (select count(*) from app_listeners where created_at > now() - interval '7 days'),
    'waves', (select count(*) from app_waves where created_at > now() - interval '7 days'),
    'messages', (select count(*) from app_messages where created_at > now() - interval '7 days'),
    'listens', (select count(*) from app_track_listens where day > current_date - 7),
    'back1', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where exists (select 1 from app_active_days x where x.device_hash = c.device_hash and x.day = c.first_day + 1)) / count(*)) end from cohort c where c.first_day <= current_date - 1),
    'back7', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where exists (select 1 from app_active_days x where x.device_hash = c.device_hash and x.day between c.first_day + 7 and c.first_day + 13)) / count(*)) end from cohort c where c.first_day <= current_date - 7),
    'daily', (select json_agg(json_build_object('day', days.d, 'active', coalesce(n.c, 0), 'joined', coalesce(j.c, 0)) order by days.d desc)
              from days
              left join (select day, count(*) c from a group by day) n on n.day = days.d
              left join (select created_at::date as day, count(*) c from app_listeners where created_at > now() - interval '31 days' group by 1) j on j.day = days.d)
  )
$$;
revoke all on function public.app_usage() from public, anon, authenticated;
