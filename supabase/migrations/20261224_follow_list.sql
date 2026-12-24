-- A profile's Following, Followers and Friends with their real numbers, in one question.
create index if not exists app_people_follows_followee_new on public.app_people_follows (followee_id, created_at desc);
create index if not exists app_people_follows_follower_new on public.app_people_follows (follower_id, created_at desc);
create index if not exists app_follows_artist_new on public.app_follows (artist_id, created_at desc);
create index if not exists app_follows_listener_new on public.app_follows (listener_id, created_at desc);

create or replace function public.app_follow_list(p_account bigint, p_me bigint default 0, p_kind text default '', p_q text default '', p_skip integer default 0, p_limit integer default 40)
returns jsonb language sql stable set search_path to 'public' as $function$
  with runs as (select id::bigint id from app_artists where account_id = p_account and listener_page = 0),
  see as (
    select exists (select 1 from app_listeners where id = p_account)
        and not exists (select 1 from app_message_blocks where blocker_id = p_account and blocked_id = p_me)
        and (p_me = p_account or not exists (select 1 from app_paused where account_id = p_account)) there,
      p_me = p_account or not coalesce((select s.private from app_wave_settings s where s.account_id = p_account), false)
        or exists (select 1 from app_people_follows where follower_id = p_me and followee_id = p_account)
        or exists (select 1 from app_follows where listener_id = p_me and artist_id in (select id from runs)) lets,
      p_me = p_account or coalesce((select s.show_following from app_wave_settings s where s.account_id = p_account), true) shows),
  off as (select blocker_id::bigint x from app_message_blocks where blocked_id = p_me union select account_id::bigint from app_paused where account_id <> p_me),
  ers as (
    select x acc, max(at) at from (
      select follower_id::bigint x, created_at at from app_people_follows where followee_id = p_account
      union all select listener_id::bigint, created_at from app_follows where artist_id in (select id from runs)) f
    where x <> p_account and x not in (select x from off) and exists (select 1 from app_listeners l where l.id = f.x) group by x),
  ing as (
    select acc, case when acc is null then art end art, max(at) at from (
      select followee_id::bigint acc, null::bigint art, created_at at from app_people_follows where follower_id = p_account
      union all select case when a.listener_page = 0 then a.account_id::bigint end, a.id::bigint, f.created_at
        from app_follows f join app_artists a on a.id = f.artist_id where f.listener_id = p_account and a.published = 1 and a.id not in (select id from runs)) f
    where acc is null or (acc <> p_account and acc not in (select x from off) and exists (select 1 from app_listeners l where l.id = f.acc)) group by 1, 2),
  every as (
    select 'following' kind, acc, art, at from ing union all select 'followers', acc, null, at from ers
    union all select 'friends', i.acc, null, greatest(i.at, e.at) from ing i join ers e on e.acc = i.acc),
  asked as (select e.* from every e, see where see.lets and (e.kind = 'followers' or see.shows) and (e.kind <> 'friends' or p_me = p_account)),
  named as (
    select e.kind, e.acc, coalesce(e.art, a.id) art, e.at,
      case when a.id is null then l.name else coalesce(nullif(a.wave_name, ''), a.name) end as name,
      case when a.id is null then l.username else coalesce(nullif(a.wave_username, ''), a.username) end as username,
      case when a.id is null then l.avatar_url else coalesce(nullif(a.wave_avatar, ''), a.avatar_url) end as avatar,
      case when a.id is null then coalesce(l.verified, 0) = 1 else coalesce(a.verified, 0) = 1 or coalesce(a.owner, 0) = 1 end as verified, coalesce(a.owner, 0) = 1 as owner
    from asked e left join app_listeners l on l.id = e.acc
      left join lateral (select * from app_artists p where p.id = e.art or (e.acc is not null and p.account_id = e.acc and p.listener_page = 0) order by p.id limit 1) a on true
    where p_kind = '' or e.kind = p_kind),
  found as (select *, exists (select 1 from app_people_follows where follower_id = p_me and followee_id = acc) or exists (select 1 from app_follows where listener_id = p_me and artist_id = art) as mine
    from named where p_q = '' or position(lower(p_q) in lower(coalesce(name, '') || ' ' || coalesce(username, ''))) > 0),
  placed as (select *, row_number() over (partition by kind order by (p_me <> p_account and acc is not distinct from p_me) desc, (p_me <> p_account and mine) desc, at desc, acc, art) n from found),
  page as (select * from placed where n > p_skip and n <= p_skip + least(p_limit, 100))
  select case when not see.there then null else jsonb_build_object(
    'hidden', jsonb_build_object('following', not (see.lets and see.shows), 'followers', not see.lets),
    'counts', (select jsonb_build_object('following', count(*) filter (where kind = 'following'), 'followers', count(*) filter (where kind = 'followers'), 'friends', count(*) filter (where kind = 'friends')) from asked),
    'found', (select coalesce(jsonb_object_agg(kind, c), '{}') from (select kind, count(*) c from found group by kind) z),
    'lists', (select coalesce(jsonb_object_agg(kind, people), '{}') from (select kind, jsonb_agg(jsonb_build_object('id', coalesce(acc, 0), 'artistId', art, 'name', name, 'username', coalesce(username, ''), 'avatar', coalesce(avatar, ''), 'verified', verified, 'owner', owner, 'following', mine,
        'followsMe', p_me > 0 and acc is not null and (exists (select 1 from app_people_follows where follower_id = acc and followee_id = p_me) or exists (select 1 from app_follows f join app_artists r on r.id = f.artist_id where f.listener_id = acc and r.account_id = p_me and r.listener_page = 0)),
        'requested', p_me > 0 and acc is not null and exists (select 1 from app_follow_requests where requester_id = p_me and owner_id = acc)) order by n) people from page group by kind) z)) end
  from see
$function$;
revoke all on function public.app_follow_list(bigint, bigint, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.app_follow_list(bigint, bigint, text, text, integer, integer) to service_role;

-- The profile's numbers leave out paused accounts, as the lists do.
create or replace function public.app_follow_counts(p_account bigint, p_artist bigint default 0)
returns table(followers bigint, following bigint, likes bigint) language sql stable set search_path to 'public' as $function$
  with runs as (select id::bigint id from app_artists where (p_account > 0 and account_id = p_account and listener_page = 0) or (p_artist > 0 and id = p_artist)),
  fans as (select follower_id::bigint x from app_people_follows where followee_id = p_account union select listener_id::bigint from app_follows where artist_id in (select id from runs)),
  mine as (
    select 'p' || followee_id k, followee_id::bigint acc from app_people_follows f where f.follower_id = p_account and exists (select 1 from app_listeners l where l.id = f.followee_id)
    union select case when a.account_id is not null and a.listener_page = 0 then 'p' || a.account_id else 'a' || a.id end, case when a.listener_page = 0 then a.account_id::bigint end from app_follows f join app_artists a on a.id = f.artist_id where f.listener_id = p_account and a.published = 1 and a.id not in (select id from runs))
  select (select count(*) from fans f join app_listeners l on l.id = f.x where f.x <> p_account and not exists (select 1 from app_paused p where p.account_id = f.x)),
    (select count(*) from mine where k <> 'p' || p_account and not exists (select 1 from app_paused p where p.account_id = mine.acc)),
    (select count(*) from app_wave_likes k join app_waves w on w.id = k.wave_id where w.status = 'live' and ((p_account > 0 and w.account_id = p_account) or (p_account = 0 and p_artist > 0 and w.artist_id = p_artist)))
$function$;
