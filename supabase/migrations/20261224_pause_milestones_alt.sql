create or replace function public.app_follower_totals() returns table(account_id bigint, n bigint) language sql stable set search_path = public as $$
  select account_id, count(*) from (
    select followee_id::bigint account_id, follower_id::bigint x from app_people_follows
    union select a.account_id::bigint, f.listener_id::bigint from app_follows f join app_artists a on a.id = f.artist_id where a.account_id is not null and a.listener_page = 0
  ) k where x <> account_id group by 1 having count(*) >= 100
$$;
revoke all on function public.app_follower_totals() from public, anon, authenticated;
grant execute on function public.app_follower_totals() to service_role;
