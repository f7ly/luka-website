-- One page per YouTube channel (removed artists aside).
create unique index if not exists app_artists_one_channel on public.app_artists (channel_id) where channel_id <> '' and not removed;

-- A removed artist comes back as it was: the page and its songs, but not what was left out for good (Shorts, streams, blocked videos).
create or replace function public.app_artist_back(p_id bigint) returns int language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  if not exists (select 1 from app_artists where id = p_id and removed) then return null; end if;
  delete from app_full_holds where kind = 'artist' and ref = p_id;
  update app_artists set removed = false, published = 1 where id = p_id;
  update app_tracks t set published = 1 where t.artist_id = p_id and t.published = 0 and (t.media_url <> '' or t.youtube_id is not null)
    and not exists (select 1 from app_skipped_videos s where s.youtube_id = t.youtube_id)
    and not exists (select 1 from app_full_holds h where h.kind = 'track' and h.ref = t.id);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.app_artist_back(bigint) from public, anon, authenticated;
grant execute on function public.app_artist_back(bigint) to service_role;
