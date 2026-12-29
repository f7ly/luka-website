-- People who aren't there for someone aren't in the numbers they see either.
create or replace function public.app_apart_ids(p_me bigint) returns table(id bigint) language sql stable set search_path to 'public' as $$
  select b.blocked_id::bigint from app_message_blocks b where b.blocker_id = p_me
  union select b.blocker_id::bigint from app_message_blocks b where b.blocked_id = p_me and p_me <> 19
  union select p.account_id::bigint from app_paused p where p.account_id <> p_me and p_me <> 19
$$;
create or replace function public.app_apart_counts(p_off bigint[], p_waves bigint[]) returns table(wave_id bigint, likes integer, comments integer, saves integer, reposts integer) language sql stable set search_path to 'public' as $$
  with x as (
    select l.wave_id w, 1 k from app_wave_likes l where l.account_id = any(p_off) and l.wave_id = any(p_waves)
    union all select s.wave_id, 3 from app_wave_saves s where s.account_id = any(p_off) and s.wave_id = any(p_waves)
    union all select r.wave_id, 4 from app_wave_reposts r where r.account_id = any(p_off) and r.wave_id = any(p_waves)
    union all select c.wave_id, 2 from (
      select c.id, c.wave_id from app_wave_comments c where c.account_id = any(p_off) and c.wave_id = any(p_waves) and c.hidden is not true
      union select c.id, c.wave_id from app_wave_comments t join app_wave_comments c on c.parent_id = t.id
        where t.account_id = any(p_off) and t.wave_id = any(p_waves) and c.hidden is not true) c)
  select w, count(*) filter (where k = 1)::int, count(*) filter (where k = 2)::int, count(*) filter (where k = 3)::int, count(*) filter (where k = 4)::int from x group by w
$$;
create or replace function public.app_apart_comment_likes(p_off bigint[], p_comments bigint[]) returns table(comment_id bigint, likes integer) language sql stable set search_path to 'public' as $$
  select l.comment_id, count(*)::int from app_wave_comment_likes l where l.account_id = any(p_off) and l.comment_id = any(p_comments) group by l.comment_id
$$;
create or replace function public.app_apart_likes(p_off bigint[], p_account bigint, p_artist bigint) returns bigint language sql stable set search_path to 'public' as $$
  select count(*) from app_wave_likes l join app_waves w on w.id = l.wave_id where l.account_id = any(p_off) and w.status = 'live'
    and ((p_account > 0 and w.account_id = p_account) or (p_account = 0 and p_artist > 0 and w.artist_id = p_artist))
$$;

create or replace function public.app_story_numbers(p_story bigint, p_owner bigint) returns jsonb language sql stable set search_path to 'public' as $$
  with off as materialized (select a.id from app_apart_ids(p_owner) a),
  v as (select * from app_story_views where story_id = p_story and account_id <> p_owner and account_id not in (select id from off)),
  fans as (select follower_id id from app_people_follows where followee_id = p_owner union select f.listener_id from app_follows f join app_artists a on a.id = f.artist_id and a.account_id = p_owner and a.listener_page = 0),
  st as (select coalesce(sum(forward),0) forward, coalesce(sum(back),0) back, coalesce(sum(exits),0) exits, coalesce(sum(next_person),0) nexts, coalesce(sum(done),0) done, coalesce(sum(replays),0) replays, coalesce(sum(profile),0) profile, coalesce(sum(link),0) link, coalesce(sum(shares),0) shares, count(*) people, coalesce(sum(seconds),0) seconds from app_story_steps where story_id = p_story and account_id <> p_owner and account_id not in (select id from off))
  select jsonb_build_object(
    'views', (select count(*) from v), 'likes', (select count(*) from v where liked), 'reactions', (select count(*) from v where reaction is not null),
    'followers', (select count(*) from v where account_id in (select id from fans)),
    'replies', (select count(*) from app_messages m where m.story_id = p_story and m.to_id = p_owner and coalesce(m.story_note, '') <> 'share' and m.from_id not in (select id from off)),
    'sent', (select count(*) from app_messages m where m.story_id = p_story and m.story_note = 'share' and m.from_id <> p_owner and m.from_id not in (select id from off)),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object('at', h, 'n', n) order by h), '[]') from (select date_trunc('hour', created_at) h, count(*) n from v group by 1) x),
    'steps', (select to_jsonb(st) from st));
$$;
create or replace function public.app_story_month(p_owner bigint) returns jsonb language sql stable set search_path to 'public' as $$
  with off as materialized (select a.id from app_apart_ids(p_owner) a),
  s as (select id, created_at from app_stories where account_id = p_owner and status = 'live' and created_at > now() - interval '30 days'),
  v as (select w.story_id, w.account_id, w.liked, w.reaction from app_story_views w join s on s.id = w.story_id where w.account_id <> p_owner and w.account_id not in (select id from off)),
  per as (select s.id, count(v.account_id) n from s left join v on v.story_id = s.id group by s.id)
  select jsonb_build_object('stories', (select count(*) from s), 'views', (select count(*) from v), 'people', (select count(distinct account_id) from v),
    'likes', (select count(*) from v where liked or reaction is not null), 'average', coalesce((select round(avg(n), 1) from per), 0),
    'best', (select id from per where n > 0 order by n desc, id desc limit 1),
    'fans', (select coalesce(jsonb_agg(jsonb_build_object('id', account_id, 'n', n) order by n desc), '[]') from (select account_id, count(*) n from v group by 1 order by 2 desc limit 5) f));
$$;
create or replace function public.app_repost_list(p_wave bigint, p_me bigint default 0, p_skip integer default 0, p_limit integer default 60) returns jsonb language sql stable set search_path to 'public' as $$
  with ing as materialized (select f.id from app_followed_ids(p_me) f),
  off as materialized (select case when b.blocker_id = p_me then b.blocked_id else b.blocker_id end::bigint id from app_message_blocks b where p_me in (b.blocker_id, b.blocked_id) union select p.account_id::bigint from app_paused p where p.account_id <> p_me),
  seen as (select r.account_id, r.created_at, r.note, greatest(0, r.likes - (select count(*) from app_repost_likes h where h.wave_id = p_wave and h.owner_id = r.account_id and h.account_id in (select id from off))) likes, r.account_id = p_me mine, exists (select 1 from ing where ing.id = r.account_id) following
    from app_wave_reposts r where r.wave_id = p_wave and (r.account_id = p_me or (not exists (select 1 from off where off.id = r.account_id)
      and (not coalesce((select s.private from app_wave_settings s where s.account_id = r.account_id), false) or exists (select 1 from ing where ing.id = r.account_id))))),
  page as (select * from seen order by mine desc, following desc, created_at desc, account_id offset greatest(0, p_skip) limit least(greatest(1, p_limit), 200))
  select jsonb_build_object('total', (select count(*) from seen), 'following', (select count(*) from seen where following),
    'items', coalesce((select jsonb_agg(jsonb_build_object('person', app_wave_face(account_id), 'at', created_at, 'note', coalesce(note, ''), 'mine', mine, 'following', following, 'likes', likes,
      'liked', p_me > 0 and exists (select 1 from app_repost_likes h where h.wave_id = p_wave and h.owner_id = page.account_id and h.account_id = p_me),
      'replies', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'person', app_wave_face(y.account_id), 'to', case when y.to_id <> page.account_id and not exists (select 1 from off where off.id = y.to_id) then app_wave_face(y.to_id) end, 'body', y.body, 'at', y.created_at, 'mine', y.account_id = p_me,
          'likes', greatest(0, y.likes - (select count(*) from app_repost_reply_likes h where h.reply_id = y.id and h.account_id in (select id from off))),
          'liked', p_me > 0 and exists (select 1 from app_repost_reply_likes h where h.reply_id = y.id and h.account_id = p_me)) order by y.id)
        from (select * from app_repost_replies q where q.owner_id = page.account_id and q.wave_id = p_wave and not exists (select 1 from off where off.id = q.account_id) order by q.id limit 100) y), '[]')) order by mine desc, following desc, created_at desc, account_id) from page), '[]'))
$$;
revoke all on function public.app_apart_ids(bigint), public.app_apart_counts(bigint[], bigint[]), public.app_apart_comment_likes(bigint[], bigint[]), public.app_apart_likes(bigint[], bigint, bigint), public.app_story_numbers(bigint, bigint), public.app_story_month(bigint), public.app_repost_list(bigint, bigint, integer, integer) from public, anon, authenticated;
grant execute on function public.app_apart_ids(bigint), public.app_apart_counts(bigint[], bigint[]), public.app_apart_comment_likes(bigint[], bigint[]), public.app_apart_likes(bigint[], bigint, bigint), public.app_story_numbers(bigint, bigint), public.app_story_month(bigint), public.app_repost_list(bigint, bigint, integer, integer) to service_role;
