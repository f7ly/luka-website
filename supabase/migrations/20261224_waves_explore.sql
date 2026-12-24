-- Which waves anyone may come across is kept by the database itself: live, for everyone, and not from a private account.
alter table public.app_waves add column if not exists explore boolean not null default false;

create or replace function public.app_wave_explore() returns trigger language plpgsql set search_path to 'public' as $function$
begin
  new.explore := new.status = 'live' and coalesce(new.visibility, 'everyone') = 'everyone'
    and not coalesce((select s.private from app_wave_settings s where s.account_id = new.account_id), false);
  return new;
end $function$;
create or replace trigger app_wave_explore_set before insert or update on public.app_waves for each row execute function public.app_wave_explore();

create or replace function public.app_account_explore() returns trigger language plpgsql set search_path to 'public' as $function$
begin
  if tg_op = 'INSERT' and not coalesce(new.private, false) then return null; end if;
  if tg_op = 'UPDATE' and new.private is not distinct from old.private then return null; end if;
  update app_waves set explore = status = 'live' and coalesce(visibility, 'everyone') = 'everyone' and not coalesce(new.private, false) where account_id = new.account_id;
  return null;
end $function$;
create or replace trigger app_account_explore_set after insert or update on public.app_wave_settings for each row execute function public.app_account_explore();

update public.app_waves set explore = false where true;
create index if not exists app_waves_explore on public.app_waves (created_at desc) where explore;
create index if not exists app_waves_explore_views on public.app_waves (views desc, id desc) where explore;

-- Friends: you follow each other (by account or by artist page), or you follow someone who has you on Close friends.
create or replace function public.app_friend_ids(p_me bigint) returns table(id bigint) language sql stable set search_path to 'public' as $function$
  with runs as (select a.id::bigint id from app_artists a where a.account_id = p_me and a.listener_page = 0),
  ing as (select followee_id::bigint x from app_people_follows where follower_id = p_me
    union select a.account_id::bigint from app_follows f join app_artists a on a.id = f.artist_id where f.listener_id = p_me and a.account_id is not null and a.listener_page = 0),
  back as (select follower_id::bigint x from app_people_follows where followee_id = p_me
    union select listener_id::bigint from app_follows where artist_id in (select r.id from runs r)
    union select owner_id::bigint from app_close_friends where friend_id = p_me)
  select ing.x from ing join back on back.x = ing.x where ing.x <> p_me
    and not exists (select 1 from app_message_blocks b where (b.blocker_id = p_me and b.blocked_id = ing.x) or (b.blocker_id = ing.x and b.blocked_id = p_me))
    and not exists (select 1 from app_paused p where p.account_id = ing.x)
$function$;
revoke all on function public.app_friend_ids(bigint) from public, anon, authenticated;
grant execute on function public.app_friend_ids(bigint) to service_role;

create or replace function public.app_find_waves(p_q text, p_v text, p_limit integer) returns table(id bigint) language sql stable set search_path to 'public', 'extensions' as $function$
  with q as (select app_fold(p_q) f),
  said as (select w.id, (case when app_fold(coalesce(w.title,'') || ' ' || coalesce(w.caption,'') || ' ' || coalesce(w.location,'')) like '%' || replace(replace(q.f, '%', ''), '_', '') || '%' then 1.5 else word_similarity(q.f, app_fold(coalesce(w.title,'') || ' ' || coalesce(w.caption,'') || ' ' || coalesce(w.location,''))) end)::real s from app_waves w, q where w.explore and q.f <> ''),
  meant as (select x.wave_id id, (1 - (x.v <=> p_v::halfvec(1024)))::real s from app_wave_vectors x where p_v is not null order by x.v <=> p_v::halfvec(1024) limit 60),
  u as (select id, s from said where s > 0.45 union all select m.id, m.s from meant m join app_waves w on w.id = m.id and w.explore where m.s > 0.55)
  select id from u group by id order by max(s) desc, id desc limit p_limit;
$function$;
