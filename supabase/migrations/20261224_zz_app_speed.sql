-- Speed: indexes for what the app really asks, and the catalog in one trip.
-- Songs: the catalog's own order, an artist's page, and the short to-do lists the clocks look through.
create index if not exists app_tracks_artist_time on app_tracks (artist_id, released_at desc nulls last, id desc);
create index if not exists app_tracks_shorts_todo on app_tracks (id desc) where short_checked = false and youtube_id <> '' and artwork_ratio < 0.9;
create index if not exists app_tracks_covers_todo on app_tracks (id desc) where cover_checked = false and published = 1;
create index if not exists app_tracks_audio_todo on app_tracks (artist_id) where media_url is null or media_url = '';
create index if not exists app_tracks_fast_todo on app_tracks (id) where audio_fast = false;
create index if not exists app_tracks_announce_todo on app_tracks (id) where announced = false;
-- Waves.
create index if not exists app_wave_comments_person on app_wave_comments (account_id, created_at desc);
create index if not exists app_wave_comments_replies on app_wave_comments (parent_id, created_at) where parent_id is not null;
create index if not exists app_wave_saves_person on app_wave_saves (account_id, created_at desc);
create index if not exists app_wave_saves_wave_time on app_wave_saves (wave_id, created_at desc);
create index if not exists app_waves_checking on app_waves (id) where status = 'checking';
create index if not exists app_waves_live_views on app_waves (views desc, id desc) where status = 'live';
create index if not exists app_waves_removed on app_waves (account_id, removed_at desc) where status = 'removed';
create index if not exists app_wave_reports_open on app_wave_reports (created_at desc) where handled = false;
create index if not exists app_stories_matched_wave on app_stories (matched_wave_id) where matched_wave_id is not null;
-- People, messages and listening.
create index if not exists app_messages_unread on app_messages (to_id) where read_at is null and gone_at is null;
create index if not exists app_message_hidden_message on app_message_hidden (message_id);
create index if not exists app_group_hidden_message on app_group_hidden (message_id);
create index if not exists app_close_friends_friend on app_close_friends (friend_id);
create index if not exists app_active_days_listener on app_active_days (listener_id);
create index if not exists app_listener_plays_most on app_listener_plays (listener_id, plays desc);
create index if not exists app_listener_plays_artist on app_listener_plays (artist_id);
create index if not exists app_listeners_words on app_listeners using gin (username gin_trgm_ops, name gin_trgm_ops);
-- The same index twice: one of each stays.
drop index if exists app_messages_story_idx;
drop index if exists app_wave_comments_wave_time;

-- Every published song for the app, in one trip, already in order. Only videos bring their description.
drop function if exists app_catalog_songs();
create function app_catalog_songs() returns json language sql stable set search_path to 'public' set work_mem to '16MB' as $$
  select coalesce(json_agg(s), '[]'::json)
  from (select id, artist_id, kind, title, case when kind = 'video' then description end as description, media_url, artwork_url, artwork_ratio, youtube_id, from_release, released_at, sort_order, created_at,
      color, canvas_url, mood, early_until, private, publish_at, explicit, genre from app_tracks where published = 1 and media_url <> ''
      order by sort_order, released_at desc nulls last, created_at desc, id desc) s;
$$;
revoke all on function app_catalog_songs() from public, anon, authenticated;
grant execute on function app_catalog_songs() to service_role;

-- Until now only in the database itself: kept here as they are there.
CREATE OR REPLACE FUNCTION public.app_delete_account(p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare touched bigint[];
begin
  select coalesce(array_agg(distinct wave_id), '{}') into touched from (
    select wave_id from app_wave_likes where account_id = p_id
    union select wave_id from app_wave_saves where account_id = p_id
    union select wave_id from app_wave_comments where account_id = p_id
  ) t;
  delete from app_wave_comment_likes where account_id = p_id or comment_id in (select id from app_wave_comments where account_id = p_id or wave_id in (select id from app_waves where account_id = p_id));
  delete from app_wave_comment_dislikes where account_id = p_id or comment_id in (select id from app_wave_comments where account_id = p_id or wave_id in (select id from app_waves where account_id = p_id));
  delete from app_comment_reports where reporter_id = p_id or comment_id in (select id from app_wave_comments where account_id = p_id);
  delete from app_wave_comments where account_id = p_id or wave_id in (select id from app_waves where account_id = p_id);
  delete from app_wave_likes where account_id = p_id or wave_id in (select id from app_waves where account_id = p_id);
  delete from app_wave_saves where account_id = p_id or wave_id in (select id from app_waves where account_id = p_id);
  delete from app_wave_reposts where account_id = p_id or wave_id in (select id from app_waves where account_id = p_id);
  delete from app_wave_not_interested where account_id = p_id or wave_id in (select id from app_waves where account_id = p_id);
  delete from app_wave_views where account_id = p_id or wave_id in (select id from app_waves where account_id = p_id);
  delete from app_wave_reports where reporter_id = p_id or wave_id in (select id from app_waves where account_id = p_id);
  delete from app_waves where account_id = p_id;
  delete from app_wave_settings where account_id = p_id;
  delete from app_close_friends where owner_id = p_id or friend_id = p_id;
  delete from app_profile_views where owner_id = p_id or viewer_id = p_id;
  delete from app_comment_stickers where account_id = p_id;
  delete from app_sound_saves where account_id = p_id;
  delete from app_message_blocks where blocker_id = p_id or blocked_id = p_id;
  delete from app_message_archive where listener_id = p_id or other_id = p_id;
  delete from app_message_reports where reporter_id = p_id or reported_id = p_id;
  delete from app_downloads where listener_id = p_id;
  delete from app_login_tickets where listener_id = p_id;
  update app_errors set account_id = null where account_id = p_id;
  delete from app_action_marks where who = 'a' || p_id;
  -- Counts on the waves its likes, saves and comments were on.
  update app_waves w set
    likes = (select count(*) from app_wave_likes l where l.wave_id = w.id),
    saves = (select count(*) from app_wave_saves s where s.wave_id = w.id),
    comments = (select count(*) from app_wave_comments c where c.wave_id = w.id)
  where w.id = any(touched);
  delete from app_listeners where id = p_id;
end;
$function$;
revoke all on function app_delete_account(p_id bigint) from public, anon, authenticated;
grant execute on function app_delete_account(p_id bigint) to service_role;

CREATE OR REPLACE FUNCTION public.app_follow_list(p_account bigint, p_me bigint DEFAULT 0, p_kind text DEFAULT ''::text, p_q text DEFAULT ''::text, p_skip integer DEFAULT 0, p_limit integer DEFAULT 40)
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
  named as (
    select e.kind, e.acc, coalesce(e.art, a.id) art, e.at,
      case when a.id is null then l.name else coalesce(nullif(a.wave_name, ''), a.name) end as name,
      case when a.id is null then l.username else coalesce(nullif(a.wave_username, ''), a.username) end as username,
      case when a.id is null then l.avatar_url else coalesce(nullif(a.wave_avatar, ''), a.avatar_url) end as avatar,
      case when a.id is null then app_badge(l.verified::int) else app_badge(a.verified::int, a.owner::int) end as verified, coalesce(a.owner, 0) = 1 as owner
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
revoke all on function app_follow_list(p_account bigint, p_me bigint, p_kind text, p_q text, p_skip integer, p_limit integer) from public, anon, authenticated;
grant execute on function app_follow_list(p_account bigint, p_me bigint, p_kind text, p_q text, p_skip integer, p_limit integer) to service_role;

CREATE OR REPLACE FUNCTION public.app_listener_gone()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  delete from app_follow_requests where requester_id = old.id or owner_id = old.id;
  delete from app_wave_collections where account_id = old.id;
  return old;
end; $function$;
revoke all on function app_listener_gone() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.app_refresh_waves_taste()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare n_near int; n_taste int; n_people int;
begin
  create temp table t_say on commit drop as
    select account_id, wave_id, w from (
      select account_id, wave_id, sum(weight * power(0.5, extract(epoch from now() - created_at) / 2592000)) as w,
             row_number() over (partition by account_id order by max(created_at) desc) as n
      from app_wave_signals g where created_at > now() - interval '180 days'
        and not exists (select 1 from app_wave_settings o where o.account_id = g.account_id and o.feed_reset_at > g.created_at)
      group by 1, 2) x
    where n <= 300;
  create index on t_say (account_id); create index on t_say (wave_id);
  delete from app_wave_near where true;
  insert into app_wave_near (wave_id, near_id, score)
    select a, b, s from (
      select p.a, p.b, (p.s / sqrt(pa.n * pb.n))::real as s, row_number() over (partition by p.a order by p.s / sqrt(pa.n * pb.n) desc) as r
      from (select x.wave_id a, y.wave_id b, sum(least(x.w, y.w)) s, count(*) c from t_say x join t_say y on y.account_id = x.account_id and y.wave_id <> x.wave_id where x.w > 0.5 and y.w > 0.5 group by 1, 2) p
      join (select wave_id, sum(w) n from t_say where w > 0.5 group by 1) pa on pa.wave_id = p.a
      join (select wave_id, sum(w) n from t_say where w > 0.5 group by 1) pb on pb.wave_id = p.b
      where p.c >= 2) z
    where r <= 30 and exists (select 1 from app_waves w where w.id = z.a) and exists (select 1 from app_waves w where w.id = z.b);
  get diagnostics n_near = row_count;
  create temp table t_taste on commit drop as
    select account_id, kind, key, sum(w)::real as score from (
      select s.account_id, 'person' as kind, case when v.artist_id is not null then 'a' || v.artist_id else 'p' || v.account_id end as key, s.w from t_say s join app_waves v on v.id = s.wave_id where v.account_id <> s.account_id
      union all select s.account_id, 'sound', v.track_id::text, s.w * 0.7 from t_say s join app_waves v on v.id = s.wave_id where v.track_id is not null
      union all select s.account_id, 'tag', lower(tg), s.w * 0.6 from t_say s join app_waves v on v.id = s.wave_id cross join lateral unnest(coalesce(v.tags, '{}'::text[])) tg) q
    group by 1, 2, 3 having abs(sum(w)) > 0.2;
  delete from app_taste where true;
  insert into app_taste (account_id, kind, key, score)
    select t.account_id, t.kind, t.key, t.score from (select *, row_number() over (partition by account_id, kind order by abs(score) desc) as r from t_taste) t
    where r <= 80 and exists (select 1 from app_listeners l where l.id = t.account_id);
  get diagnostics n_taste = row_count;
  delete from app_taste_near where true;
  insert into app_taste_near (account_id, near_id, score)
    select a, b, s from (
      select x.account_id a, y.account_id b, (sum(x.score * y.score) / nullif(max(nx.n) * max(ny.n), 0))::real as s,
             row_number() over (partition by x.account_id order by sum(x.score * y.score) / nullif(max(nx.n) * max(ny.n), 0) desc) as r
      from app_taste x join app_taste y on y.kind = x.kind and y.key = x.key and y.account_id <> x.account_id
      join (select account_id, sqrt(sum(score * score)) n from app_taste group by 1) nx on nx.account_id = x.account_id
      join (select account_id, sqrt(sum(score * score)) n from app_taste group by 1) ny on ny.account_id = y.account_id
      group by 1, 2 having count(*) >= 2) z
    where r <= 40 and s > 0.15;
  get diagnostics n_people = row_count;
  return jsonb_build_object('near', n_near, 'taste', n_taste, 'people', n_people);
end $function$;
revoke all on function app_refresh_waves_taste() from public, anon, authenticated;
grant execute on function app_refresh_waves_taste() to service_role;

CREATE OR REPLACE FUNCTION public.app_wave_algo_stats(p_days integer)
 RETURNS TABLE(algo text, views bigint, people bigint, watched numeric, finished numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select v.algo, count(*), count(distinct coalesce('a' || v.account_id, 'd' || v.device)),
    round(avg(least(1.5, v.seconds / greatest(w.duration, 3)))::numeric, 4), round(avg(case when v.done then 1 else 0 end)::numeric, 4)
  from app_wave_watches v join app_waves w on w.id = v.wave_id
  where v.algo is not null and v.created_at > now() - make_interval(days => p_days) and coalesce(v.account_id, 0) <> w.account_id group by v.algo;
$function$;
revoke all on function app_wave_algo_stats(p_days integer) from public, anon, authenticated;
grant execute on function app_wave_algo_stats(p_days integer) to service_role;

CREATE OR REPLACE FUNCTION public.app_wave_best_times(p_owner bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with fans as (
    select follower_id id from app_people_follows where followee_id = p_owner
    union select f.listener_id from app_follows f join app_artists a on a.id = f.artist_id and a.account_id = p_owner and a.listener_page = 0
    union select v.account_id from app_wave_watches v join app_waves w on w.id = v.wave_id and w.account_id = p_owner where v.account_id is not null and v.created_at > now() - interval '56 days'
  ),
  seen as (
    select distinct v.account_id id, date_trunc('hour', v.created_at at time zone 'Asia/Riyadh') h
    from app_wave_watches v where v.account_id in (select id from fans where id <> p_owner) and v.created_at > now() - interval '56 days'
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
$function$;
revoke all on function app_wave_best_times(p_owner bigint) from public, anon, authenticated;
grant execute on function app_wave_best_times(p_owner bigint) to service_role;

CREATE OR REPLACE FUNCTION public.app_wave_face(p_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_strip_nulls(jsonb_build_object('id', l.id, 'artistId', a.id,
    'name', coalesce(case when a.id is null then l.name else coalesce(nullif(a.wave_name, ''), a.name) end, ''),
    'username', coalesce(case when a.id is null then l.username else coalesce(nullif(a.wave_username, ''), a.username) end, ''),
    'avatar', coalesce(case when a.id is null then l.avatar_url else coalesce(nullif(a.wave_avatar, ''), a.avatar_url) end, ''),
    'verified', case when a.id is null then app_badge(l.verified::int) else app_badge(a.verified::int, a.owner::int) end,
    'owner', case when coalesce(a.owner, 0) = 1 then true end))
  from app_listeners l left join lateral (select * from app_artists p where p.account_id = l.id and p.listener_page = 0 order by p.id limit 1) a on true where l.id = p_id
$function$;
revoke all on function app_wave_face(p_id bigint) from public, anon, authenticated;
grant execute on function app_wave_face(p_id bigint) to service_role;

CREATE OR REPLACE FUNCTION public.app_wave_insights(p_wave bigint, p_owner bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with w as (select * from app_waves where id = p_wave and account_id = p_owner),
  v as (select x.* from app_wave_watches x join w on w.id = x.wave_id where coalesce(x.account_id, 0) <> p_owner)
  select jsonb_build_object(
    'views', (select count(*) from v),
    'reached', (select count(distinct coalesce('a' || account_id, 'd' || device)) from v),
    'seconds', (select coalesce(sum(seconds), 0) from v),
    'finished', (select count(*) from v where done),
    'followers', (select count(distinct v.account_id) from v join w on true where v.account_id is not null and (exists (select 1 from app_people_follows f where f.follower_id = v.account_id and f.followee_id = p_owner) or (w.artist_id is not null and exists (select 1 from app_follows f where f.listener_id = v.account_id and f.artist_id = w.artist_id)))),
    'signed', (select count(distinct account_id) from v where account_id is not null),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'views', n) order by d), '[]') from (select (created_at at time zone 'Asia/Riyadh')::date d, count(*) n from v where created_at > now() - interval '28 days' group by 1) s),
    'hold', (select coalesce(jsonb_agg(round(100.0 * (select count(*) from v where done or seconds >= (select greatest(duration, 1) from w) * step / 10.0) / greatest((select count(*) from v), 1)) order by step), '[]') from generate_series(0, 10) step)
  ) from w;
$function$;
revoke all on function app_wave_insights(p_wave bigint, p_owner bigint) from public, anon, authenticated;
grant execute on function app_wave_insights(p_wave bigint, p_owner bigint) to service_role;

CREATE OR REPLACE FUNCTION public.app_wave_recent_stats(p_hours integer DEFAULT 24)
 RETURNS TABLE(wave_id bigint, views bigint, finished bigint, seconds double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select v.wave_id, count(*), count(*) filter (where v.done), coalesce(sum(v.seconds), 0)::double precision
  from app_wave_watches v
  where v.created_at >= now() - make_interval(hours => greatest(1, least(p_hours, 720)))
  group by v.wave_id
$function$;
revoke all on function app_wave_recent_stats(p_hours integer) from public, anon, authenticated;
grant execute on function app_wave_recent_stats(p_hours integer) to service_role;

CREATE OR REPLACE FUNCTION public.app_waves_overview(p_owner bigint, p_days integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with mine as (select id from app_waves where account_id = p_owner and status <> 'removed'),
  v as (select x.* from app_wave_watches x join mine on mine.id = x.wave_id where coalesce(x.account_id, 0) <> p_owner and x.created_at > now() - make_interval(days => p_days * 2)),
  cut as (select now() - make_interval(days => p_days) t)
  select jsonb_build_object(
    'views', (select count(*) from v, cut where created_at > t), 'viewsBefore', (select count(*) from v, cut where created_at <= t),
    'reached', (select count(distinct coalesce('a' || account_id, 'd' || device)) from v, cut where created_at > t),
    'likes', (select count(*) from app_wave_likes l join mine on mine.id = l.wave_id, cut where l.created_at > t and l.account_id <> p_owner), 'likesBefore', (select count(*) from app_wave_likes l join mine on mine.id = l.wave_id, cut where l.created_at <= t and l.created_at > now() - make_interval(days => p_days * 2) and l.account_id <> p_owner),
    'comments', (select count(*) from app_wave_comments c join mine on mine.id = c.wave_id, cut where c.created_at > t and c.account_id <> p_owner), 'commentsBefore', (select count(*) from app_wave_comments c join mine on mine.id = c.wave_id, cut where c.created_at <= t and c.created_at > now() - make_interval(days => p_days * 2) and c.account_id <> p_owner),
    'followers', (select count(*) from app_people_follows f, cut where f.followee_id = p_owner and f.created_at > t) + (select count(*) from app_follows f join app_artists a on a.id = f.artist_id and a.account_id = p_owner and a.listener_page = 0, cut where f.created_at > t),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'views', n) order by d), '[]') from (select (created_at at time zone 'Asia/Riyadh')::date d, count(*) n from v, cut where created_at > t group by 1) s),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'views', n) order by h), '[]') from (select extract(hour from created_at at time zone 'Asia/Riyadh')::int h, count(*) n from v, cut where created_at > t group by 1) s),
    'top', (select coalesce(jsonb_agg(jsonb_build_object('id', wave_id, 'views', n) order by n desc), '[]') from (select wave_id, count(*) n from v, cut where created_at > t group by 1 order by 2 desc limit 9) s)
  );
$function$;
revoke all on function app_waves_overview(p_owner bigint, p_days integer) from public, anon, authenticated;
grant execute on function app_waves_overview(p_owner bigint, p_days integer) to service_role;

CREATE OR REPLACE FUNCTION public.increment_site_visit(p_visit_date text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  INSERT INTO public.site_visits (visit_date, visits)
  VALUES (p_visit_date, 1)
  ON CONFLICT (visit_date)
  DO UPDATE SET visits = public.site_visits.visits + 1;
$function$;
revoke all on function increment_site_visit(p_visit_date text) from public, anon, authenticated;
grant execute on function increment_site_visit(p_visit_date text) to service_role;

CREATE OR REPLACE FUNCTION public.luka_username_base(src text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
declare s text := lower(coalesce(src, '')); latin text;
begin
  -- A name with Latin letters uses only them (Rashed AlMajid | راشد الماجد → rashedalmajid).
  latin := regexp_replace(s, '[^a-z0-9 ._]+', ' ', 'g');
  if latin ~ '[a-z]{2}' then s := latin;
  else s := translate(s, 'ابتثجحخدذرزسشصضطظعغفقكلمنهويىةءأإآؤئ', 'abtgjhkdzrzsssdtzagfqklmnhwyyhaaaawy');
  end if;
  s := regexp_replace(s, '[^a-z0-9._]+', '', 'g');
  s := regexp_replace(s, '^[._]+|[._]+$', '', 'g');
  return left(s, 20);
end $function$;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;
revoke all on function rls_auto_enable() from public, anon, authenticated;

create or replace trigger app_listener_gone after delete on app_listeners for each row execute function app_listener_gone();
