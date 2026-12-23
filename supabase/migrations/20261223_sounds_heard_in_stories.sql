-- Content ID listens to stories too, and to every public song in the app (most played first).
alter table public.app_stories add column if not exists matched_track_id bigint, add column if not exists match_offset real, add column if not exists match_score real, add column if not exists content_checked_at timestamptz, add column if not exists sound_print text;
alter table public.app_waves add column if not exists sound_print text;
create index if not exists app_stories_unheard on public.app_stories (id desc) where kind = 'video' and content_checked_at is null;
create or replace function public.app_heard_songs(p_more int) returns json language sql stable set search_path to 'public' as $$
  with ok as (
    select t.id, t.media_url, a.content_id, p.track_id is not null as printed from app_tracks t join app_artists a on a.id = t.artist_id left join app_track_prints p on p.track_id = t.id
    where t.published = 1 and coalesce(t.private, 0) = 0 and (t.early_until is null or t.early_until < now()) and t.media_url like '/media/audio/%'),
  plays as (select track_id, count(*) n from app_track_listens group by track_id),
  own as (select id, media_url from ok where content_id and not printed order by id desc limit 400),
  more as (select ok.id, ok.media_url from ok left join plays on plays.track_id = ok.id where not ok.content_id and not ok.printed order by coalesce(plays.n, 0) desc, ok.id desc limit greatest(0, p_more))
  select json_build_object('songs', (select coalesce(json_agg(x), '[]'::json) from (select * from own union all select * from more) x),
    'printed', (select coalesce(json_agg(id), '[]'::json) from ok where printed), 'left', (select count(*) from ok where not printed), 'newest', (select max(made_at) from app_track_prints));
$$;
revoke all on function public.app_heard_songs(int) from public, anon, authenticated;
grant execute on function public.app_heard_songs(int) to service_role;
