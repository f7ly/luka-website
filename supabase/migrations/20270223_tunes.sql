-- Each song's tune beside its points: which notes sound, for telling another performance of it (only ever for a person to look at).
alter table public.app_track_peaks add column if not exists tune text not null default '';

-- Songs whose points aren't made yet, or whose sound file is another one since: whoever has it on first, then the most played.
create or replace function public.app_peaks_todo(p_more int) returns json language sql stable set search_path to 'public' as $$
  with ok as (
    select t.id, t.media_url, coalesce(a.content_id, false) as own, p.track_id is not null and p.version = 1 and p.tune <> '' and p.file = t.media_url as made
    from app_tracks t join app_artists a on a.id = t.artist_id left join app_track_peaks p on p.track_id = t.id
    where t.published = 1 and coalesce(t.private, 0) = 0 and not coalesce(a.removed, false) and (t.early_until is null or t.early_until < now()) and t.media_url like '/media/audio/%'),
  plays as (select track_id, count(*) n from app_track_listens group by track_id),
  todo as (select ok.id, ok.media_url from ok left join plays on plays.track_id = ok.id where not made order by own desc, coalesce(plays.n, 0) desc, ok.id desc limit greatest(0, p_more))
  select json_build_object('songs', (select coalesce(json_agg(todo), '[]'::json) from todo), 'made', (select coalesce(json_agg(id), '[]'::json) from ok where made), 'left', (select count(*) from ok where not made))
$$;
revoke all on function public.app_peaks_todo(int) from public, anon, authenticated;
grant execute on function public.app_peaks_todo(int) to service_role;
