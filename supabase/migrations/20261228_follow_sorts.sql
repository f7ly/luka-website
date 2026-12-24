-- Your own lists in an order you pick (closest first, newest, oldest, the ones you see least or most), and how many new waves each has for you.
create or replace function public.app_follow_ties(p_me bigint) returns table (acc bigint, seen bigint, score bigint)
language sql stable set search_path = '' as $$
  select w.account_id::bigint, sum(x.v)::bigint, sum(x.s)::bigint from (
    select wave_id, 1 v, 1 s from public.app_wave_views where account_id = p_me and created_at > now() - interval '90 days'
    union all select wave_id, 0, 4 from public.app_wave_likes where account_id = p_me and created_at > now() - interval '90 days'
    union all select wave_id, 0, 6 from public.app_wave_comments where account_id = p_me and created_at > now() - interval '90 days') x
  join public.app_waves w on w.id = x.wave_id where p_me > 0 and w.account_id <> p_me group by 1
$$;
revoke all on function public.app_follow_ties(bigint) from public, anon, authenticated;
grant execute on function public.app_follow_ties(bigint) to service_role;

drop function if exists public.app_follow_list(bigint, bigint, text, text, integer, integer);
create function public.app_follow_list(p_account bigint, p_me bigint DEFAULT 0, p_kind text DEFAULT ''::text, p_q text DEFAULT ''::text, p_skip integer DEFAULT 0, p_limit integer DEFAULT 40, p_sort text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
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
  ties as materialized (select * from app_follow_ties(case when p_me = p_account then p_me else 0 end)),
  named as (
    select e.kind, e.acc, coalesce(e.art, a.id) art, e.at, coalesce(t.seen, 0) seen, coalesce(t.score, 0) score,
      case when a.id is null then l.name else coalesce(nullif(a.wave_name, ''), a.name) end as name,
      case when a.id is null then l.username else coalesce(nullif(a.wave_username, ''), a.username) end as username,
      case when a.id is null then l.avatar_url else coalesce(nullif(a.wave_avatar, ''), a.avatar_url) end as avatar,
      case when a.id is null then app_badge(l.verified::int) else app_badge(a.verified::int, a.owner::int) end as verified, coalesce(a.owner, 0) = 1 as owner
    from asked e left join app_listeners l on l.id = e.acc left join ties t on t.acc = e.acc
      left join lateral (select * from app_artists p where p.id = e.art or (e.acc is not null and p.account_id = e.acc and p.listener_page = 0) order by p.id limit 1) a on true
    where (p_kind = '' or e.kind = p_kind) and (p_sort <> 'most' or coalesce(t.seen, 0) > 0)),
  found as (select *, exists (select 1 from app_people_follows where follower_id = p_me and followee_id = acc) or exists (select 1 from app_follows where listener_id = p_me and artist_id = art) as mine
    from named where p_q = '' or position(lower(p_q) in lower(coalesce(name, '') || ' ' || coalesce(username, ''))) > 0),
  placed as (select *, row_number() over (partition by kind order by (p_me <> p_account and acc is not distinct from p_me) desc, (p_me <> p_account and mine) desc,
      case p_sort when 'latest' then 0 when 'earliest' then -extract(epoch from at) when 'least' then -score when 'most' then seen else score end desc, at desc, acc, art) n from found),
  page as (select * from placed where n > p_skip and n <= p_skip + least(p_limit, 100))
  select case when not see.there then null else jsonb_build_object(
    'hidden', jsonb_build_object('following', not (see.lets and see.shows), 'followers', not see.lets),
    'counts', (select jsonb_build_object('following', count(*) filter (where kind = 'following'), 'followers', count(*) filter (where kind = 'followers'), 'friends', count(*) filter (where kind = 'friends')) from asked),
    'found', (select coalesce(jsonb_object_agg(kind, c), '{}') from (select kind, count(*) c from found group by kind) z),
    'lists', (select coalesce(jsonb_object_agg(kind, people), '{}') from (select kind, jsonb_agg(jsonb_build_object('id', coalesce(acc, 0), 'artistId', art, 'name', name, 'username', coalesce(username, ''), 'avatar', coalesce(avatar, ''), 'verified', verified, 'owner', owner, 'following', mine,
        'followsMe', p_me > 0 and acc is not null and (exists (select 1 from app_people_follows where follower_id = acc and followee_id = p_me) or exists (select 1 from app_follows f join app_artists r on r.id = f.artist_id where f.listener_id = acc and r.account_id = p_me and r.listener_page = 0)),
        'fresh', case when p_me = p_account and mine and kind <> 'followers' and acc is not null then (select count(*) from app_waves w where w.account_id = page.acc and w.status = 'live' and w.visibility in ('everyone', 'followers') and w.created_at > now() - interval '14 days'
          and not exists (select 1 from app_wave_views v where v.wave_id = w.id and v.account_id = p_me)) else 0 end,
        'requested', p_me > 0 and acc is not null and exists (select 1 from app_follow_requests where requester_id = p_me and owner_id = acc)) order by n) people from page group by kind) z)) end
  from see
$function$;
revoke all on function public.app_follow_list(bigint, bigint, text, text, integer, integer, text) from public, anon, authenticated;
grant execute on function public.app_follow_list(bigint, bigint, text, text, integer, integer, text) to service_role;
notify pgrst, 'reload schema';
