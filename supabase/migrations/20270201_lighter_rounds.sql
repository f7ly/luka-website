-- The rounds that look for new files and for songs without a vector: what's new is found first, by its number or its time,
-- and only that is read further. Nothing else about them changes.
create or replace function public.app_new_files(p_after text, p_limit integer)
 returns table(name text, at text) language sql stable security definer set search_path to '' as $$
  with fresh as materialized (
    select o.name, o.bucket_id, coalesce(o.updated_at, o.created_at) as at from storage.objects o
    where p_after is null or coalesce(o.updated_at, o.created_at) > p_after::timestamptz)
  select f.name, f.at::text from fresh f
  where f.bucket_id in ('luka-media', 'luka-private') and f.name !~ '^(covers|diagnostics|audio/yt-)' and f.name !~ '\.part[1-9]\d*$'
  order by f.at, f.name limit least(greatest(p_limit, 1), 50);
$$;
create or replace function public.app_vectors_missing(p_limit integer)
 returns table(kind text, id bigint, words text) language sql stable set search_path to 'public' as $$
  with songs as materialized (select t.id from app_tracks t where t.published = 1 except select x.track_id from app_track_vectors x)
  (select 'wave', w.id, left(concat_ws(' ', w.title, w.caption, w.location, t.title), 600) from app_waves w left join app_wave_vectors x on x.wave_id = w.id left join app_tracks t on t.id = w.track_id
    where x.wave_id is null and w.status = 'live' and length(concat_ws('', w.title, w.caption, w.location, t.title)) > 1 order by w.id desc limit p_limit)
  union all
  (select 'track', t.id, left(concat_ws(' ', t.title, a.name, t.genre, t.mood), 400) from songs m join app_tracks t on t.id = m.id join app_artists a on a.id = t.artist_id order by t.id desc limit p_limit)
  limit p_limit;
$$;
revoke all on function public.app_new_files(text, integer) from public, anon, authenticated;
revoke all on function public.app_vectors_missing(integer) from public, anon, authenticated;
grant execute on function public.app_new_files(text, integer) to service_role;
grant execute on function public.app_vectors_missing(integer) to service_role;
