-- What the server has and these files didn't say in full: written down as it is there, changes nothing on it.
create table if not exists app_milestones (account_id bigint not null, kind text not null, ref bigint default 0 not null, level bigint not null, at timestamp with time zone default now() not null, FOREIGN KEY (account_id) REFERENCES app_listeners(id) ON DELETE CASCADE, PRIMARY KEY (kind, account_id, ref));
alter table app_milestones enable row level security;
create table if not exists app_paused (account_id bigint not null, paused_at timestamp with time zone default now() not null, FOREIGN KEY (account_id) REFERENCES app_listeners(id) ON DELETE CASCADE, PRIMARY KEY (account_id));
alter table app_paused enable row level security;
create table if not exists app_sign_in_tries (state_hash text not null, ticket_hash text not null, nonce text not null, verifier text not null, web boolean default false not null, lang text default 'en'::text not null, used boolean default false not null, pass_hash text, sub text, name text, username text, expires_at timestamp with time zone not null, way text not null, listener_id bigint, passed boolean default false not null, email text, email_ok boolean default false not null, picture text, FOREIGN KEY (listener_id) REFERENCES app_listeners(id) ON DELETE CASCADE, CHECK ((way = ANY (ARRAY['google'::text, 'telegram'::text, 'discord'::text, 'phone'::text]))), PRIMARY KEY (state_hash), UNIQUE (ticket_hash));
alter table app_sign_in_tries enable row level security;
create table if not exists app_sign_ins (sub text not null, listener_id bigint not null, created_at timestamp with time zone default now() not null, way text not null, UNIQUE (listener_id, way), PRIMARY KEY (way, sub), CHECK ((way = ANY (ARRAY['google'::text, 'telegram'::text, 'discord'::text, 'phone'::text]))), FOREIGN KEY (listener_id) REFERENCES app_listeners(id) ON DELETE CASCADE);
alter table app_sign_ins enable row level security;
CREATE INDEX IF NOT EXISTS app_follow_requests_owner ON app_follow_requests USING btree (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS app_milestones_account ON app_milestones USING btree (account_id);
CREATE INDEX IF NOT EXISTS app_sign_in_tries_listener ON app_sign_in_tries USING btree (listener_id);
CREATE INDEX IF NOT EXISTS app_wave_collection_items_wave ON app_wave_collection_items USING btree (wave_id);
CREATE INDEX IF NOT EXISTS app_wave_collections_account ON app_wave_collections USING btree (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS app_wave_comment_likes_comment ON app_wave_comment_likes USING btree (comment_id);
CREATE INDEX IF NOT EXISTS app_wave_comments_wave ON app_wave_comments USING btree (wave_id, created_at DESC);
CREATE INDEX IF NOT EXISTS app_wave_reposts_recent ON app_wave_reposts USING btree (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS app_wave_views_algo ON app_wave_views USING btree (algo, created_at DESC) WHERE (algo IS NOT NULL);
CREATE INDEX IF NOT EXISTS app_wave_views_viewer ON app_wave_views USING btree (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS app_waves_account ON app_waves USING btree (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS app_waves_artist ON app_waves USING btree (artist_id, created_at DESC);
CREATE INDEX IF NOT EXISTS app_waves_live ON app_waves USING btree (status, created_at DESC);
CREATE INDEX IF NOT EXISTS app_waves_track ON app_waves USING btree (track_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.app_counts_check(p_days integer DEFAULT NULL::integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int;
begin
  with real_ as (
    select w.id, w.views, w.likes, w.comments, w.saves, w.shares, w.reposts,
      (select count(*)::int from app_wave_views v where v.wave_id = w.id and v.counted) rv, (select count(*)::int from app_wave_likes x where x.wave_id = w.id) rl,
      (select count(*)::int from app_wave_comments x where x.wave_id = w.id and not x.hidden) rc, (select count(*)::int from app_wave_saves x where x.wave_id = w.id) rs, (select count(*)::int from app_wave_shares x where x.wave_id = w.id) rh,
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
end $function$;

CREATE OR REPLACE FUNCTION public.app_full_let_go(p_kind text, p_ref bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare held app_full_holds%rowtype; page bigint;
begin
  delete from app_full_holds where kind = p_kind and ref = p_ref returning * into held;
  if not found then return false; end if;
  if p_kind = 'track' then
    select artist_id into page from app_tracks where id = p_ref;
    update app_full_holds set was = jsonb_set(was, '{tracks}', coalesce(was->'tracks', '[]') || to_jsonb(p_ref)) where kind = 'artist' and ref = page;
    if not found then update app_tracks set published = 1 where id = p_ref; end if;
  elsif p_kind = 'artist' then
    update app_artists set published = 1 where id = p_ref;
    update app_tracks t set published = 1 where t.artist_id = p_ref and t.published = 0
      and (t.id in (select x::bigint from jsonb_array_elements_text(coalesce(held.was->'tracks', '[]')) x)
        or (t.created_at > held.created_at and (t.media_url <> '' or t.youtube_id is not null) and exists (select 1 from app_artists a where a.id = p_ref and a.auto_publish = 1)))
      and not exists (select 1 from app_skipped_videos s where s.youtube_id = t.youtube_id);
  end if;
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.app_full_music(p_actor bigint, p_kind text, p_ref bigint, p_act text, p_reason text DEFAULT ''::text, p_skip text[] DEFAULT '{}'::text[])
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare song app_tracks%rowtype; page app_artists%rowtype; safe boolean; held app_full_holds%rowtype; said text; owner_id bigint; word text;
begin
  if p_actor is distinct from 19 or exists (select 1 from app_listeners where id = p_actor and locked is not null) then return 'no'; end if;
  if p_kind = 'track' then
    select * into song from app_tracks where id = p_ref for update; if not found then return 'gone'; end if;
    word := song.title; select account_id into owner_id from app_artists where id = song.artist_id;
  elsif p_kind = 'artist' then
    select * into page from app_artists where id = p_ref for update; if not found then return 'gone'; end if;
    word := page.name; owner_id := page.account_id;
  else return 'no'; end if;
  select * into held from app_full_holds where kind = p_kind and ref = p_ref;

  if p_kind = 'track' then
    if p_act = 'hide' then
      if held.ref is not null then return 'same'; end if;
      if song.published <> 1 then return 'no'; end if;
      insert into app_full_holds (kind, ref) values ('track', p_ref);
      update app_tracks set published = 0 where id = p_ref;
    elsif p_act = 'show' then
      if not app_full_let_go('track', p_ref) then return 'same'; end if;
    elsif p_act = 'delete' then
      insert into app_skipped_videos (youtube_id, reason) select k, 'Deleted' from unnest(array_append(p_skip, song.youtube_id)) k where coalesce(k, '') <> '' on conflict do nothing;
      delete from app_full_holds where kind = 'track' and ref = p_ref;
      delete from app_tracks where id = p_ref;
    else return 'no'; end if;
  else
    safe := page.owner = 1 or coalesce(app_full_safe(page.account_id), false);
    if p_act in ('hide', 'ban', 'delete') and safe then return 'no'; end if;
    if p_act in ('ban', 'unban') and page.account_id is not null then return app_full_person(p_actor, page.account_id, p_act, p_reason); end if;
    if p_act = 'ban' and coalesce(p_reason, '') = '' then return 'reason'; end if;
    if p_act = 'hide' or p_act = 'ban' then
      if held.ref is not null then
        if p_act = 'hide' or held.was ? 'ban' then return 'same'; end if;
        update app_full_holds set was = was || '{"ban": true, "hidden": true}' where kind = 'artist' and ref = p_ref;
      else
        if page.published <> 1 then return 'no'; end if;
        insert into app_full_holds (kind, ref, was) values ('artist', p_ref, jsonb_build_object('tracks', (select coalesce(jsonb_agg(id), '[]') from app_tracks where artist_id = p_ref and published = 1)) || case when p_act = 'ban' then '{"ban": true}'::jsonb else '{}' end);
        update app_artists set published = 0 where id = p_ref;
        update app_tracks set published = 0 where artist_id = p_ref and published = 1;
      end if;
    elsif p_act = 'unban' then
      if not coalesce(held.was ? 'ban', false) then return 'same'; end if;
      if held.was ? 'hidden' then update app_full_holds set was = was - 'ban' - 'hidden' where kind = 'artist' and ref = p_ref;
      else perform app_full_let_go('artist', p_ref); end if;
    elsif p_act = 'show' then
      if held.ref is null then return 'same'; end if;
      if held.was ? 'ban' then return 'no'; end if;
      perform app_full_let_go('artist', p_ref);
    elsif p_act = 'delete' then
      delete from app_full_holds where (kind = 'artist' and ref = p_ref) or (kind = 'track' and ref in (select id from app_tracks where artist_id = p_ref));
      delete from app_artists where id = p_ref;
    else return 'no'; end if;
  end if;
  perform app_full_note(p_actor, p_kind, p_ref, owner_id, p_act, jsonb_build_object('name', word) || case when coalesce(p_reason, '') = '' then '{}'::jsonb else jsonb_build_object('reason', left(p_reason, 60)) end);
  return 'ok';
end $function$;

CREATE OR REPLACE FUNCTION public.app_full_person(p_actor bigint, p_target bigint, p_act text, p_reason text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare who app_listeners%rowtype; said text := 'ok'; held app_full_holds%rowtype;
begin
  if p_actor is distinct from 19 or exists (select 1 from app_listeners where id = p_actor and locked is not null) then return 'no'; end if;
  select * into who from app_listeners where id = p_target for update;
  if not found then return 'gone'; end if;
  if p_act in ('ban', 'hide', 'delete') and app_full_safe(p_target) then return 'no'; end if;
  if p_target = 19 then return 'no'; end if;
  if p_act in ('ban', 'unban', 'verify', 'unverify', 'label', 'unlabel') then
    if p_act = 'ban' and coalesce(p_reason, '') = '' then return 'reason'; end if;
    said := app_power_do(p_actor, p_target, p_act, left(coalesce(p_reason, ''), 60));
  elsif p_act in ('special', 'unspecial') then
    perform app_set_special_access(p_target, p_act = 'special');
  elsif p_act = 'hide' then
    insert into app_full_holds (kind, ref, was) values ('person', p_target,
      jsonb_build_object('paused', who.locked is distinct from 'ban' and exists (select 1 from app_paused where account_id = p_target))) on conflict do nothing;
    if not found then return 'same'; end if;
    insert into app_paused (account_id, paused_at) values (p_target, now()) on conflict do nothing;
  elsif p_act = 'show' then
    delete from app_full_holds where kind = 'person' and ref = p_target returning * into held;
    if not found then return 'same'; end if;
    if not coalesce((held.was->>'paused')::boolean, false) then
      if who.locked = 'ban' then
        update app_power_log set was = was - 'paused' where id = (select max(id) from app_power_log where target_id = p_target and act = 'ban');
      else delete from app_paused where account_id = p_target; end if;
    end if;
  elsif p_act = 'delete' then
    perform app_full_note(p_actor, 'person', p_target, p_target, 'delete', jsonb_build_object('name', who.name, 'username', who.username));
    delete from app_full_holds where kind = 'person' and ref = p_target;
    perform app_delete_account(p_target);
    return 'ok';
  else return 'no'; end if;
  if said = 'ok' then perform app_full_note(p_actor, 'person', p_target, p_target, p_act, case when coalesce(p_reason, '') = '' then '{}'::jsonb else jsonb_build_object('reason', left(p_reason, 60)) end); end if;
  return said;
end $function$;

CREATE OR REPLACE FUNCTION public.app_repost_list(p_wave bigint, p_me bigint DEFAULT 0, p_skip integer DEFAULT 0, p_limit integer DEFAULT 60)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with ing as materialized (select f.id from app_followed_ids(p_me) f),
  off as materialized (select case when b.blocker_id = p_me then b.blocked_id else b.blocker_id end::bigint id from app_message_blocks b where p_me in (b.blocker_id, b.blocked_id) union select p.account_id::bigint from app_paused p where p.account_id <> p_me),
  seen as (select r.account_id, r.created_at, r.note, r.likes, r.account_id = p_me mine, exists (select 1 from ing where ing.id = r.account_id) following
    from app_wave_reposts r where r.wave_id = p_wave and (r.account_id = p_me or (not exists (select 1 from off where off.id = r.account_id)
      and (not coalesce((select s.private from app_wave_settings s where s.account_id = r.account_id), false) or exists (select 1 from ing where ing.id = r.account_id))))),
  page as (select * from seen order by mine desc, following desc, created_at desc, account_id offset greatest(0, p_skip) limit least(greatest(1, p_limit), 200))
  select jsonb_build_object('total', (select count(*) from seen), 'following', (select count(*) from seen where following),
    'items', coalesce((select jsonb_agg(jsonb_build_object('person', app_wave_face(account_id), 'at', created_at, 'note', coalesce(note, ''), 'mine', mine, 'following', following, 'likes', likes,
      'liked', p_me > 0 and exists (select 1 from app_repost_likes h where h.wave_id = p_wave and h.owner_id = page.account_id and h.account_id = p_me),
      'replies', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'person', app_wave_face(y.account_id), 'to', case when y.to_id <> page.account_id then app_wave_face(y.to_id) end, 'body', y.body, 'at', y.created_at, 'mine', y.account_id = p_me, 'likes', y.likes,
          'liked', p_me > 0 and exists (select 1 from app_repost_reply_likes h where h.reply_id = y.id and h.account_id = p_me)) order by y.id)
        from (select * from app_repost_replies q where q.owner_id = page.account_id and q.wave_id = p_wave and not exists (select 1 from off where off.id = q.account_id) order by q.id limit 100) y), '[]')) order by mine desc, following desc, created_at desc, account_id) from page), '[]'))
$function$;

CREATE OR REPLACE FUNCTION public.app_set_special_access(p_account bigint, p_on boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare was jsonb; who app_listeners%rowtype;
begin
  select * into who from app_listeners where id = p_account for update;
  if not found then return null; end if;
  if p_on then
    insert into app_special_access (account_id) values (p_account) on conflict do nothing;
    if not found then return true; end if;
    if not who.owner_account then
      select jsonb_build_object('pages', coalesce(jsonb_object_agg(id::text, verified), '{}'::jsonb)) into was
        from app_artists where account_id = p_account and owner = 0 and verified <> 2;
      if who.verified not in (2, 4) then was := was || jsonb_build_object('person', who.verified); end if;
      update app_special_access set marks = was where account_id = p_account;
      update app_listeners set verified = 3 where id = p_account and verified not in (2, 4);
      update app_artists set verified = 3 where account_id = p_account and owner = 0 and verified <> 2;
    end if;
  else
    delete from app_special_access where account_id = p_account returning marks into was;
    if not found then return false; end if;
    update app_listeners set verified = coalesce((was->>'person')::smallint, 0) where id = p_account and verified = 3;
    update app_artists set verified = coalesce((was->'pages'->>(id::text))::smallint, 0) where account_id = p_account and verified = 3;
  end if;
  insert into studio_activity (action, entity, entity_id, detail, created_at)
    values (case when p_on then 'gave' else 'took back' end, 'special access', p_account::text, 'Special Access: ' || left(who.name, 200), to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'));
  return p_on;
end $function$;

do $$ declare f regprocedure; begin
  for f in select oid from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_counts_check', 'app_full_let_go', 'app_full_music', 'app_full_person', 'app_repost_list', 'app_set_special_access') loop
    execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
