-- Files nothing uses any more: when a row that had them goes, or gets another file, they're put on a list, and a while
-- later (an hour for private ones, a day for the rest) the server deletes those that still nobody uses.
create table if not exists app_files_left (path text primary key, at timestamptz not null default now());
alter table app_files_left enable row level security;
revoke all on app_files_left from public, anon, authenticated;
grant select, insert, update, delete on app_files_left to service_role;

-- The files named in some text.
create or replace function app_files_in(p_text text) returns setof text language sql immutable set search_path to '' as $$
  select distinct m[1] from regexp_matches(coalesce(p_text, ''), '((?:dm|waves|tickets|closed/audio|audio|covers|canvas|uploads|listeners|artists|faces)/[A-Za-z0-9_./-]*[A-Za-z0-9_-]\.[A-Za-z0-9]{2,5})', 'g') m;
$$;
revoke all on function app_files_in(text) from public, anon, authenticated;
grant execute on function app_files_in(text) to service_role;

-- tg_argv: the columns that hold files.
create or replace function app_files_let_go() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare was text := ''; now_is text := ''; o jsonb := to_jsonb(old); n jsonb; k text;
begin
  if tg_op = 'UPDATE' then n := to_jsonb(new); end if;
  foreach k in array tg_argv loop
    was := was || ' ' || coalesce(o ->> k, ''); if n is not null then now_is := now_is || ' ' || coalesce(n ->> k, ''); end if;
  end loop;
  if btrim(was) = '' or was = now_is then return null; end if;
  insert into app_files_left (path) select f from app_files_in(was) f where strpos(now_is, f) = 0 on conflict (path) do update set at = now();
  return null;
end $$;
revoke all on function app_files_let_go() from public, anon, authenticated;
grant execute on function app_files_let_go() to service_role;

drop trigger if exists files_left on app_tracks;
create trigger files_left after delete or update of media_url, artwork_url, canvas_url, raw_path on app_tracks for each row execute function app_files_let_go('media_url', 'artwork_url', 'canvas_url', 'raw_path');
drop trigger if exists files_left on app_artists;
create trigger files_left after delete or update of avatar_url, cover_url, wave_avatar on app_artists for each row execute function app_files_let_go('avatar_url', 'cover_url', 'wave_avatar');
drop trigger if exists files_left on app_posts;
create trigger files_left after delete or update of image_url on app_posts for each row execute function app_files_let_go('image_url');
drop trigger if exists files_left on app_presaves;
create trigger files_left after delete or update of cover_url on app_presaves for each row execute function app_files_let_go('cover_url');
drop trigger if exists files_left on app_listeners;
create trigger files_left after delete or update of avatar_url, spotlight on app_listeners for each row execute function app_files_let_go('avatar_url', 'spotlight');
drop trigger if exists files_left on app_messages;
create trigger files_left after delete or update of media on app_messages for each row execute function app_files_let_go('media');
drop trigger if exists files_left on app_group_messages;
create trigger files_left after delete or update of media on app_group_messages for each row execute function app_files_let_go('media');
drop trigger if exists files_left on app_waves;
create trigger files_left after delete or update of video_path, poster_path, own_sound_path, media, overlays on app_waves for each row execute function app_files_let_go('video_path', 'poster_path', 'own_sound_path', 'media', 'overlays');
drop trigger if exists files_left on app_stories;
create trigger files_left after delete or update of media_path, poster_path, drawing_path, overlays, stickers, layout on app_stories for each row execute function app_files_let_go('media_path', 'poster_path', 'drawing_path', 'overlays', 'stickers', 'layout');
drop trigger if exists files_left on app_wave_comments;
create trigger files_left after delete or update of media_path on app_wave_comments for each row execute function app_files_let_go('media_path');
drop trigger if exists files_left on app_comment_stickers;
create trigger files_left after delete or update of path on app_comment_stickers for each row execute function app_files_let_go('path');
drop trigger if exists files_left on app_wave_settings;
create trigger files_left after delete or update of background_path, background_video on app_wave_settings for each row execute function app_files_let_go('background_path', 'background_video');
drop trigger if exists files_left on tickets;
create trigger files_left after delete or update of image_url, admin_image_url, user_replies on tickets for each row execute function app_files_let_go('image_url', 'admin_image_url', 'user_replies');

-- Of these files, the ones something still uses.
create or replace function public.app_files_used(p_paths text[]) returns setof text language sql stable security definer set search_path to 'public' as $function$
  select p from unnest(p_paths) p where
    exists (select 1 from app_listeners t where strpos(t.avatar_url, p) > 0 or strpos(t.spotlight::text, p) > 0)
    or exists (select 1 from app_artists t where strpos(concat_ws(' ', t.avatar_url, t.cover_url, t.wave_avatar), p) > 0)
    or exists (select 1 from app_wave_settings t where strpos(concat_ws(' ', t.background_path, t.background_video), p) > 0)
    or exists (select 1 from app_waves t where strpos(concat_ws(' ', t.video_path, t.poster_path, t.own_sound_path, t.media::text, t.overlays::text, t.stitch::text, t.join_files::text), p) > 0)
    or exists (select 1 from app_stories t where strpos(concat_ws(' ', t.media_path, t.poster_path, t.drawing_path, t.overlays::text, t.stickers::text, t.layout::text), p) > 0)
    or exists (select 1 from app_wave_comments t where strpos(t.media_path, p) > 0)
    or exists (select 1 from app_comment_stickers t where strpos(t.path, p) > 0)
    or exists (select 1 from app_messages t where strpos(t.media::text, p) > 0)
    or exists (select 1 from app_group_messages t where strpos(t.media::text, p) > 0)
    or exists (select 1 from app_posts t where strpos(t.image_url, p) > 0)
    or exists (select 1 from app_presaves t where strpos(t.cover_url, p) > 0)
    or exists (select 1 from app_tracks t where strpos(concat_ws(' ', t.artwork_url, t.media_url, t.canvas_url, t.raw_path), p) > 0)
    or exists (select 1 from app_system_notes t where strpos(concat_ws(' ', t.cover, t.data::text), p) > 0)
    or exists (select 1 from tickets t where strpos(concat_ws(' ', t.image_url, t.admin_image_url, t.user_replies), p) > 0)
    or exists (select 1 from studio_library t where strpos(concat_ws(' ', t.media_url, t.artwork_url, t.external_url), p) > 0)
    or exists (select 1 from content t where strpos(concat_ws(' ', t.file_url, t.artwork_url, t.external_url), p) > 0)
    or exists (select 1 from artist_milestones t where strpos(t.artwork_url, p) > 0)
    or exists (select 1 from settings t where strpos(t.value, p) > 0);
$function$;
revoke all on function app_files_used(text[]) from public, anon, authenticated;
grant execute on function app_files_used(text[]) to service_role;

-- The next ones to delete. What's used again, or isn't there any more, leaves the list.
create or replace function app_files_to_drop(p_limit int) returns setof text language plpgsql security definer set search_path to 'public' as $$
declare due text[]; inside text[];
begin
  select array_agg(path) into due from (select path from app_files_left
    where at < now() - case when path ~ '^(dm|waves|tickets|closed)/' then interval '1 hour' else interval '1 day' end
    order by at limit least(greatest(p_limit, 1), 100)) d;
  if due is null then return; end if;
  delete from app_files_left where path in (select app_files_used(due));
  select array_agg(distinct o.name) into inside from storage.objects o, unnest(due) d(p)
    where o.bucket_id in ('luka-media', 'luka-private') and (o.name = d.p or o.name like replace(d.p, '_', '\_') || '.part%');
  delete from app_files_left l where l.path = any(due) and not exists (select 1 from unnest(coalesce(inside, '{}')) i where i = l.path or starts_with(i, l.path || '.part'));
  return query select i from unnest(coalesce(inside, '{}')) i where exists (select 1 from app_files_left l where l.path = i or starts_with(i, l.path || '.part'));
end $$;
revoke all on function app_files_to_drop(int) from public, anon, authenticated;
grant execute on function app_files_to_drop(int) to service_role;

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
  delete from app_messages_later where to_id = p_id;
  delete from app_story_reports where reporter_id = p_id;
  update app_playlist_items set added_by = null where added_by = p_id;
  update app_wave_shares set account_id = null, device = null where account_id = p_id;
  delete from tickets where listener_id = p_id;
  -- The page that only held the songs it sent up goes with it (an artist's own page stays).
  delete from app_artists where account_id = p_id and listener_page = 1;
  -- Every file under its own name, whether or not something still points at it.
  insert into app_files_left (path) select o.name from storage.objects o
    where o.bucket_id in ('luka-media', 'luka-private') and (o.name like 'waves/' || p_id || '/%' or o.name like 'dm/' || p_id || '/%' or o.name like 'listeners/' || p_id || '-%')
    on conflict do nothing;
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
revoke all on function app_delete_account(bigint) from public, anon, authenticated;
grant execute on function app_delete_account(bigint) to service_role;
