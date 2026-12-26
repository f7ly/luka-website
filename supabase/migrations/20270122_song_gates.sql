-- The Top 50, counted here: only songs that play, by artists who are here. This week's most played first, then of all time,
-- then the newest, taking turns between artists.
create or replace function app_chart_songs(p_since text, p_limit int) returns table (track_id bigint, listeners bigint) language sql stable set search_path to 'public' as $$
  with songs as (
    select t.id, t.released_at, row_number() over (partition by t.artist_id order by t.released_at desc nulls last, t.id desc) turn
    from app_tracks t join app_artists a on a.id = t.artist_id left join app_listeners l on l.id = a.account_id
    where t.published = 1 and coalesce(t.private, 0) = 0 and coalesce(t.media_url, '') <> '' and (t.publish_at is null or t.publish_at <= now()) and (t.early_until is null or t.early_until <= now())
      and a.published = 1 and l.locked is distinct from 'ban'),
  heard as (select x.track_id id, count(*) filter (where x.day::text >= p_since) week, count(*) ever from app_track_listens x group by 1)
  select s.id, coalesce(h.week, 0) from songs s left join heard h on h.id = s.id
  order by coalesce(h.week, 0) desc, coalesce(h.ever, 0) desc, s.turn, s.id desc limit least(greatest(p_limit, 1), 200);
$$;
revoke all on function app_chart_songs(text, int) from public, anon, authenticated;
grant execute on function app_chart_songs(text, int) to service_role;

-- Posts' pictures are files too.
create or replace function app_files_in(p_text text) returns setof text language sql immutable set search_path to '' as $$
  select distinct m[1] from regexp_matches(coalesce(p_text, ''), '((?:dm|waves|tickets|closed/audio|audio|covers|canvas|uploads|posts|listeners|artists|faces)/[A-Za-z0-9_./-]*[A-Za-z0-9_-]\.[A-Za-z0-9]{2,5})', 'g') m;
$$;
revoke all on function app_files_in(text) from public, anon, authenticated;
grant execute on function app_files_in(text) to service_role;
