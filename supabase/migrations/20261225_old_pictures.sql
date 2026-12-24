-- Which of these files something still shows. A profile's old picture is deleted once a new one is up, never while anything uses it.
create or replace function public.app_files_used(p_paths text[]) returns setof text
language sql stable security definer set search_path to 'public' as $$
  select p from unnest(p_paths) p where
    exists (select 1 from app_listeners t where strpos(t.avatar_url, p) > 0 or strpos(t.spotlight::text, p) > 0)
    or exists (select 1 from app_artists t where strpos(concat_ws(' ', t.avatar_url, t.cover_url, t.wave_avatar), p) > 0)
    or exists (select 1 from app_wave_settings t where strpos(concat_ws(' ', t.background_path, t.background_video), p) > 0)
    or exists (select 1 from app_waves t where strpos(concat_ws(' ', t.video_path, t.poster_path, t.own_sound_path, t.media::text, t.overlays::text, t.stitch::text), p) > 0)
    or exists (select 1 from app_stories t where strpos(concat_ws(' ', t.media_path, t.poster_path, t.drawing_path, t.overlays::text, t.stickers::text, t.layout::text), p) > 0)
    or exists (select 1 from app_wave_comments t where strpos(t.media_path, p) > 0)
    or exists (select 1 from app_comment_stickers t where strpos(t.path, p) > 0)
    or exists (select 1 from app_messages t where strpos(t.media::text, p) > 0)
    or exists (select 1 from app_group_messages t where strpos(t.media::text, p) > 0)
    or exists (select 1 from app_posts t where strpos(t.image_url, p) > 0)
    or exists (select 1 from app_presaves t where strpos(t.cover_url, p) > 0)
    or exists (select 1 from app_tracks t where strpos(t.artwork_url, p) > 0)
    or exists (select 1 from app_system_notes t where strpos(concat_ws(' ', t.cover, t.data::text), p) > 0);
$$;
revoke all on function public.app_files_used(text[]) from public, anon, authenticated;
grant execute on function public.app_files_used(text[]) to service_role;
