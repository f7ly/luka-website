-- The app's own account over songs and artist pages: hide, bring back, ban, delete. What it hid stays hidden whatever the artist
-- or the channel reading does; LuKa Studio brings it back by publishing it (which lets go of the hold first).
create or replace function public.app_full_keep_hidden() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'app_artists' then
    if exists (select 1 from app_full_holds where kind = 'artist' and ref = new.id) then new.published := 0; end if;
  elsif exists (select 1 from app_full_holds where (kind = 'track' and ref = new.id) or (kind = 'artist' and ref = new.artist_id)) then new.published := 0;
  end if;
  return new;
end $$;
drop trigger if exists app_full_keep_hidden on public.app_artists;
create trigger app_full_keep_hidden before update of published on public.app_artists for each row when (new.published = 1 and old.published = 0) execute function public.app_full_keep_hidden();
drop trigger if exists app_full_keep_hidden on public.app_tracks;
create trigger app_full_keep_hidden before update of published on public.app_tracks for each row when (new.published = 1 and old.published = 0) execute function public.app_full_keep_hidden();
drop trigger if exists app_full_keep_hidden_new on public.app_tracks;
create trigger app_full_keep_hidden_new before insert on public.app_tracks for each row when (new.published = 1) execute function public.app_full_keep_hidden();

-- Lets go of a hold and puts back what was there before it (songs that came in meanwhile too).
create or replace function public.app_full_let_go(p_kind text, p_ref bigint) returns boolean language plpgsql set search_path = public as $$
declare held app_full_holds%rowtype; page bigint;
begin
  delete from app_full_holds where kind = p_kind and ref = p_ref returning * into held;
  if not found then return false; end if;
  if p_kind = 'track' then
    select artist_id into page from app_tracks where id = p_ref;
    -- Its page is hidden as well: it comes back with the page.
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
end $$;

create or replace function public.app_full_music(p_actor bigint, p_kind text, p_ref bigint, p_act text, p_reason text default '', p_skip text[] default '{}') returns text
language plpgsql set search_path = public as $$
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
      -- The channel and release reading would bring it in again otherwise.
      insert into app_skipped_videos (youtube_id, reason) select k, 'Deleted' from unnest(array_append(p_skip, song.youtube_id)) k where coalesce(k, '') <> '' on conflict do nothing;
      delete from app_full_holds where kind = 'track' and ref = p_ref;
      delete from app_tracks where id = p_ref;
    else return 'no'; end if;
  else
    safe := page.owner = 1 or coalesce(app_full_safe(page.account_id), false);
    if p_act in ('hide', 'ban', 'delete') and safe then return 'no'; end if;
    -- A page run by an account is banned with the account; one without an account, by itself.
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
      -- Hidden before it was banned: hidden still.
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
end $$;

-- What is hidden or banned, as the catalog would give it: for the app's own account only (the server checks who asks).
create or replace function public.app_full_hidden() returns json language sql stable set search_path = public as $$
  with held as (select kind, ref, was from app_full_holds where kind in ('artist', 'track')),
  pages as (
    select a.*, 'page' as why from app_artists a where a.id in (select ref from held where kind = 'artist')
    union all select a.*, 'account' from app_artists a join app_listeners l on l.id = a.account_id where l.locked = 'ban' and a.published = 1),
  songs as (
    select t.*, case when t.id in (select ref from held where kind = 'track') then 'song' else 'page' end as why from app_tracks t where t.media_url <> '' and (
      t.id in (select ref from held where kind = 'track')
      or t.id in (select x::bigint from held, jsonb_array_elements_text(coalesce(was->'tracks', '[]')) x where kind = 'artist')
      or (t.published = 1 and t.artist_id in (select id from pages where why = 'account'))))
  select json_build_object(
    'artists', (select coalesce(json_agg(json_build_object('id', id, 'name', name, 'username', username, 'bio', bio, 'avatar_url', avatar_url, 'cover_url', cover_url, 'channel_url', channel_url, 'verified', verified, 'owner', owner,
      'sort_order', sort_order, 'subscribers', subscribers, 'listener_page', listener_page, 'account_id', account_id, 'hidden', why)), '[]') from pages),
    'tracks', (select coalesce(json_agg(json_build_object('id', id, 'artist_id', artist_id, 'kind', kind, 'title', title, 'media_url', media_url, 'artwork_url', artwork_url, 'artwork_ratio', artwork_ratio, 'youtube_id', youtube_id,
      'from_release', from_release, 'released_at', released_at, 'sort_order', sort_order, 'created_at', created_at, 'color', color, 'canvas_url', canvas_url, 'mood', mood, 'hidden', why)), '[]') from songs))
$$;

do $do$ declare f text; begin
  foreach f in array array['app_full_keep_hidden()', 'app_full_let_go(text,bigint)', 'app_full_music(bigint,text,bigint,text,text,text[])', 'app_full_hidden()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $do$;
