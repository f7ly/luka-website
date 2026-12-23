-- The numbers on a profile, counted from what's really there: each follower once (whether they follow the person or
-- the artist page they run), nobody who's gone, never yourself; and the likes given to their waves.
create or replace function public.app_follow_counts(p_account bigint, p_artist bigint default 0) returns table(followers bigint, following bigint, likes bigint) language sql stable set search_path = public as $$
  with runs as (select id::bigint id from app_artists where (p_account > 0 and account_id = p_account and listener_page = 0) or (p_artist > 0 and id = p_artist)),
  fans as (select follower_id::bigint x from app_people_follows where followee_id = p_account union select listener_id::bigint from app_follows where artist_id in (select id from runs)),
  mine as (
    select 'p' || followee_id k from app_people_follows f where f.follower_id = p_account and exists (select 1 from app_listeners l where l.id = f.followee_id)
    union select case when a.account_id is not null and a.listener_page = 0 then 'p' || a.account_id else 'a' || a.id end from app_follows f join app_artists a on a.id = f.artist_id where f.listener_id = p_account and a.published = 1 and a.id not in (select id from runs))
  select (select count(*) from fans f join app_listeners l on l.id = f.x where f.x <> p_account),
    (select count(*) from mine where k <> 'p' || p_account),
    (select count(*) from app_wave_likes k join app_waves w on w.id = k.wave_id where w.status = 'live' and ((p_account > 0 and w.account_id = p_account) or (p_account = 0 and p_artist > 0 and w.artist_id = p_artist)))
$$;
revoke all on function public.app_follow_counts(bigint, bigint) from public, anon, authenticated;
grant execute on function public.app_follow_counts(bigint, bigint) to service_role;
