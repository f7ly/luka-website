-- A song of more than one artist's: once in the app, under all their names and on each one's page.
alter table app_tracks add column if not exists with_ids bigint[] not null default '{}';
create or replace function app_catalog_songs() returns json language sql stable set search_path to 'public' set work_mem to '16MB' as $$
  select coalesce(json_agg(s), '[]'::json)
  from (select id, artist_id, kind, title, case when kind = 'video' then description end as description, media_url, artwork_url, artwork_ratio, youtube_id, from_release, released_at, sort_order, created_at,
      color, canvas_url, mood, early_until, private, publish_at, explicit, genre, with_ids from app_tracks where published = 1 and media_url <> ''
      order by sort_order, released_at desc nulls last, created_at desc, id desc) s;
$$;
revoke all on function app_catalog_songs() from public, anon, authenticated;
grant execute on function app_catalog_songs() to service_role;
