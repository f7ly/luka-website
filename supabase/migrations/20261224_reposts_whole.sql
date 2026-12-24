-- Reposts, whole: their numbers kept as they change, nothing left behind by what's gone, and the line over the name and
-- the list behind it each in one question.

-- How many times a wave was reposted, and how many hearts a repost has: kept by the database itself.
alter table public.app_waves add column if not exists reposts integer not null default 0;
alter table public.app_wave_reposts add column if not exists likes integer not null default 0;

-- A repost goes with its wave or its account; its hearts go with it.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'app_wave_reposts_wave_fkey') then
    alter table public.app_wave_reposts add constraint app_wave_reposts_wave_fkey foreign key (wave_id) references public.app_waves(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_wave_reposts_account_fkey') then
    alter table public.app_wave_reposts add constraint app_wave_reposts_account_fkey foreign key (account_id) references public.app_listeners(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'app_repost_likes_repost_fkey') then
    alter table public.app_repost_likes add constraint app_repost_likes_repost_fkey foreign key (owner_id, wave_id) references public.app_wave_reposts(account_id, wave_id) on delete cascade;
  end if;
end $$;
create index if not exists app_repost_likes_repost on public.app_repost_likes (owner_id, wave_id);

create or replace trigger count_reposts after insert or delete on public.app_wave_reposts for each row execute function app_row_count('app_waves', 'reposts', 'wave_id');
create or replace function public.app_repost_like_count() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then update app_wave_reposts set likes = likes + 1 where account_id = new.owner_id and wave_id = new.wave_id;
  else update app_wave_reposts set likes = greatest(0, likes - 1) where account_id = old.owner_id and wave_id = old.wave_id; end if;
  return null;
end $$;
create or replace trigger count_repost_likes after insert or delete on public.app_repost_likes for each row execute function app_repost_like_count();
update public.app_waves w set reposts = x.n from (select wave_id, count(*)::int n from public.app_wave_reposts group by 1) x where x.wave_id = w.id and w.reposts <> x.n;
update public.app_wave_reposts r set likes = x.n from (select wave_id, owner_id, count(*)::int n from public.app_repost_likes group by 1, 2) x where x.wave_id = r.wave_id and x.owner_id = r.account_id and r.likes <> x.n;

-- The checker counts them again too.
create or replace function public.app_counts_check(p_days int default null) returns int language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  with real_ as (
    select w.id, w.views, w.likes, w.comments, w.saves, w.shares, w.reposts,
      (select count(*)::int from app_wave_views v where v.wave_id = w.id and v.counted) rv, (select count(*)::int from app_wave_likes x where x.wave_id = w.id) rl,
      (select count(*)::int from app_wave_comments x where x.wave_id = w.id) rc, (select count(*)::int from app_wave_saves x where x.wave_id = w.id) rs, (select count(*)::int from app_wave_shares x where x.wave_id = w.id) rh,
      (select count(*)::int from app_wave_reposts x where x.wave_id = w.id) rr
    from app_waves w where p_days is null or w.created_at > now() - make_interval(days => p_days) for update),
  off_ as (select r.id, x.field, x.was, x.now_is from real_ r, lateral (values ('views', r.views, r.rv), ('likes', r.likes, r.rl), ('comments', r.comments, r.rc), ('saves', r.saves, r.rs), ('shares', r.shares, r.rh), ('reposts', r.reposts, r.rr)) x(field, was, now_is) where x.was is distinct from x.now_is),
  noted as (insert into app_count_fixes (wave_id, field, was, now_is) select id, field, was, now_is from off_ returning 1),
  put as (update app_waves w set views = r.rv, likes = r.rl, comments = r.rc, saves = r.rs, shares = r.rh, reposts = r.rr from real_ r where w.id = r.id and exists (select 1 from off_ o where o.id = w.id) returning 1)
  select count(*) into n from noted;
  update app_wave_comments c set likes = x.l, dislikes = x.d from (select c2.id, (select count(*)::int from app_wave_comment_likes a where a.comment_id = c2.id) l, (select count(*)::int from app_wave_comment_dislikes a where a.comment_id = c2.id) d from app_wave_comments c2) x
    where c.id = x.id and (coalesce(c.likes, 0), coalesce(c.dislikes, 0)) is distinct from (x.l, x.d);
  update app_wave_reposts r set likes = x.n from (select r2.account_id, r2.wave_id, (select count(*)::int from app_repost_likes l where l.owner_id = r2.account_id and l.wave_id = r2.wave_id) n from app_wave_reposts r2) x
    where r.account_id = x.account_id and r.wave_id = x.wave_id and r.likes <> x.n;
  return n;
end $$;

-- Who an account shows as in Waves: the page it runs, else itself.
create or replace function public.app_wave_face(p_id bigint) returns jsonb language sql stable set search_path to 'public' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', l.id, 'artistId', a.id,
    'name', coalesce(case when a.id is null then l.name else coalesce(nullif(a.wave_name, ''), a.name) end, ''),
    'username', coalesce(case when a.id is null then l.username else coalesce(nullif(a.wave_username, ''), a.username) end, ''),
    'avatar', coalesce(case when a.id is null then l.avatar_url else coalesce(nullif(a.wave_avatar, ''), a.avatar_url) end, ''),
    'verified', case when a.id is null then coalesce(l.verified, 0) = 1 else coalesce(a.verified, 0) = 1 or coalesce(a.owner, 0) = 1 end,
    'owner', case when coalesce(a.owner, 0) = 1 then true end))
  from app_listeners l left join lateral (select * from app_artists p where p.account_id = l.id and p.listener_page = 0 order by p.id limit 1) a on true where l.id = p_id
$$;

-- The accounts someone follows, an artist's page being the account that runs it; without anyone blocked either way or paused.
create or replace function public.app_followed_ids(p_me bigint) returns table(id bigint) language sql stable set search_path to 'public' as $$
  select x from (select followee_id::bigint x from app_people_follows where follower_id = p_me
    union select a.account_id::bigint from app_follows f join app_artists a on a.id = f.artist_id where f.listener_id = p_me and a.account_id is not null and a.listener_page = 0) f
  where x <> p_me and not exists (select 1 from app_message_blocks b where (b.blocker_id = p_me and b.blocked_id = x) or (b.blocker_id = x and b.blocked_id = p_me))
    and not exists (select 1 from app_paused p where p.account_id = x)
$$;

-- The line over the name on these waves: who of the people you follow reposted each (three faces, newest first, with their
-- words, and how many in all), who liked it, and your own words with yours.
create or replace function public.app_repost_line(p_me bigint, p_ids bigint[]) returns table(wave_id bigint, n integer, reposted jsonb, liked jsonb, note text) language sql stable set search_path to 'public' as $$
  with ing as materialized (select f.id from app_followed_ids(p_me) f),
  w as (select x.id, x.account_id from app_waves x where x.id = any(p_ids)),
  re as (select w.id, r.account_id, r.note, row_number() over (partition by w.id order by r.created_at desc) k, count(*) over (partition by w.id) n
    from w cross join ing join app_wave_reposts r on r.account_id = ing.id and r.wave_id = w.id where ing.id <> w.account_id),
  li as (select w.id, l.account_id, row_number() over (partition by w.id order by l.created_at desc) k
    from w cross join ing join app_wave_likes l on l.account_id = ing.id and l.wave_id = w.id where ing.id <> w.account_id
      and coalesce((select s.show_likes from app_wave_settings s where s.account_id = ing.id), true)),
  a as (select re.id, max(re.n)::int n, jsonb_agg(app_wave_face(re.account_id) || case when coalesce(re.note, '') <> '' then jsonb_build_object('note', re.note) else '{}' end order by re.k) by from re where re.k <= 3 group by re.id),
  b as (select li.id, jsonb_agg(app_wave_face(li.account_id) order by li.k) by from li where li.k <= 3 group by li.id)
  select w.id, coalesce(a.n, 0), coalesce(a.by, '[]'), coalesce(b.by, '[]'), coalesce(m.note, '')
  from w left join a on a.id = w.id left join b on b.id = w.id left join app_wave_reposts m on m.wave_id = w.id and m.account_id = p_me
  where a.id is not null or b.id is not null or coalesce(m.note, '') <> ''
$$;

-- Everyone who reposted a wave: yours first, then the people you follow, then the rest, newest first. A private account's
-- is for its followers; nobody blocked or paused.
create or replace function public.app_repost_list(p_wave bigint, p_me bigint default 0, p_skip integer default 0, p_limit integer default 60) returns jsonb language sql stable set search_path to 'public' as $$
  with ing as materialized (select f.id from app_followed_ids(p_me) f),
  seen as (select r.account_id, r.created_at, r.note, r.likes, r.account_id = p_me mine, exists (select 1 from ing where ing.id = r.account_id) following
    from app_wave_reposts r where r.wave_id = p_wave and (r.account_id = p_me or (
      not exists (select 1 from app_message_blocks b where (b.blocker_id = p_me and b.blocked_id = r.account_id) or (b.blocker_id = r.account_id and b.blocked_id = p_me))
      and not exists (select 1 from app_paused p where p.account_id = r.account_id)
      and (not coalesce((select s.private from app_wave_settings s where s.account_id = r.account_id), false) or exists (select 1 from ing where ing.id = r.account_id))))),
  page as (select * from seen order by mine desc, following desc, created_at desc, account_id offset greatest(0, p_skip) limit least(greatest(1, p_limit), 200))
  select jsonb_build_object('total', (select count(*) from seen), 'following', (select count(*) from seen where following),
    'items', coalesce((select jsonb_agg(jsonb_build_object('person', app_wave_face(account_id), 'at', created_at, 'note', coalesce(note, ''), 'mine', mine, 'following', following, 'likes', likes,
      'liked', p_me > 0 and exists (select 1 from app_repost_likes h where h.wave_id = p_wave and h.owner_id = page.account_id and h.account_id = p_me)) order by mine desc, following desc, created_at desc, account_id) from page), '[]'))
$$;

revoke all on function public.app_counts_check(int), public.app_repost_like_count(), public.app_wave_face(bigint), public.app_followed_ids(bigint), public.app_repost_line(bigint, bigint[]), public.app_repost_list(bigint, bigint, integer, integer) from public, anon, authenticated;
grant execute on function public.app_wave_face(bigint), public.app_followed_ids(bigint), public.app_repost_line(bigint, bigint[]), public.app_repost_list(bigint, bigint, integer, integer) to service_role;
