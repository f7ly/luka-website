-- The chart, when few songs were played this week: each artist's best known song first (the order a singer's songs
-- are kept in), not their newest; artists still take turns.
CREATE OR REPLACE FUNCTION public.app_chart_songs(p_since text, p_limit integer)
 RETURNS TABLE(track_id bigint, listeners bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with songs as (
    select t.id, coalesce(nullif(t.sort_order, 0), 9999) known,
      row_number() over (partition by t.artist_id order by coalesce(nullif(t.sort_order, 0), 9999), t.released_at desc nulls last, t.id desc) turn
    from app_tracks t join app_artists a on a.id = t.artist_id left join app_listeners l on l.id = a.account_id
    where t.published = 1 and coalesce(t.private, 0) = 0 and coalesce(t.media_url, '') <> '' and (t.publish_at is null or t.publish_at <= now()) and (t.early_until is null or t.early_until <= now())
      and a.published = 1 and l.locked is distinct from 'ban'),
  heard as (select x.track_id id, count(*) filter (where x.day::text >= p_since) week, count(*) ever from app_track_listens x group by 1)
  select s.id, coalesce(h.week, 0) from songs s left join heard h on h.id = s.id
  order by coalesce(h.week, 0) desc, coalesce(h.ever, 0) desc, s.turn, s.known, s.id desc limit least(greatest(p_limit, 1), 200);
$function$;
revoke all on function public.app_chart_songs(text, integer) from public, anon, authenticated;
grant execute on function public.app_chart_songs(text, integer) to service_role;
