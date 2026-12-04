create table if not exists public.site_places (
  visit_date text not null,
  country_code text not null,
  visits bigint not null default 0 check (visits >= 0),
  primary key (visit_date, country_code)
);

create index if not exists idx_site_places_date on public.site_places (visit_date);
create index if not exists idx_site_places_country_date on public.site_places (country_code, visit_date);

alter table public.site_places enable row level security;
revoke all on table public.site_places from anon, authenticated;
grant select, insert, update, delete on table public.site_places to service_role;

create or replace function public.increment_site_place(p_visit_date text, p_country_code text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_visit_date is null or p_visit_date !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Invalid visit date';
  end if;
  if p_country_code is null or p_country_code !~ '^[A-Z]{2}$' then
    return;
  end if;

  insert into public.site_places (visit_date, country_code, visits)
  values (p_visit_date, p_country_code, 1)
  on conflict (visit_date, country_code)
  do update set visits = public.site_places.visits + 1;
end;
$$;

revoke all on function public.increment_site_place(text, text) from public, anon, authenticated;
grant execute on function public.increment_site_place(text, text) to service_role;
