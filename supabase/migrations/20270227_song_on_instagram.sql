-- The song in Instagram’s own music (the number of its page there): sharing to an Instagram story opens it, with its sound.
alter table app_tracks add column if not exists instagram_audio text not null default '' check (instagram_audio ~ '^[0-9]{0,24}$');
create or replace function app_catalog_songs() returns json language sql stable set search_path to 'public' set work_mem to '16MB' as $$
  select coalesce(json_agg(s), '[]'::json)
  from (select id, artist_id, kind, title, case when kind = 'video' then description end as description, media_url, artwork_url, artwork_ratio, youtube_id, from_release, released_at, sort_order, created_at,
      color, canvas_url, mood, early_until, private, publish_at, explicit, genre, with_ids, instagram_audio from app_tracks where published = 1 and media_url <> ''
      order by sort_order, released_at desc nulls last, created_at desc, id desc) s;
$$;
revoke all on function app_catalog_songs() from public, anon, authenticated;
grant execute on function app_catalog_songs() to service_role;
