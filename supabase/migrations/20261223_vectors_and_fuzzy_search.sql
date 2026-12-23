-- Songs and waves as vectors (pgvector), and search that forgives spelling (pg_trgm).
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create or replace function public.app_fold(t text) returns text language sql immutable parallel safe set search_path to 'public' as $$
  select trim(regexp_replace(translate(regexp_replace(lower(coalesce(t, '')), '[ً-ٰٟـ]', '', 'g'), 'أإآٱىئؤة_#', 'ااااييوه  '), '\s+', ' ', 'g'));
$$;
create table if not exists public.app_track_vectors (track_id bigint primary key references public.app_tracks(id) on delete cascade, v extensions.halfvec(1024) not null, made_at timestamptz not null default now());
create table if not exists public.app_wave_vectors (wave_id bigint primary key references public.app_waves(id) on delete cascade, v extensions.halfvec(1024) not null, made_at timestamptz not null default now());
alter table public.app_track_vectors enable row level security;
alter table public.app_wave_vectors enable row level security;
create index if not exists app_track_vectors_near on public.app_track_vectors using hnsw (v extensions.halfvec_cosine_ops);
create index if not exists app_wave_vectors_near on public.app_wave_vectors using hnsw (v extensions.halfvec_cosine_ops);
create index if not exists app_waves_words on public.app_waves using gin (public.app_fold(coalesce(title,'') || ' ' || coalesce(caption,'') || ' ' || coalesce(location,'')) extensions.gin_trgm_ops);
create index if not exists app_tracks_words on public.app_tracks using gin (public.app_fold(title) extensions.gin_trgm_ops);

create or replace function public.app_vectors_missing(p_limit int) returns table (kind text, id bigint, words text) language sql stable set search_path to 'public' as $$
  (select 'wave', w.id, left(concat_ws(' ', w.title, w.caption, w.location, t.title), 600) from app_waves w left join app_wave_vectors x on x.wave_id = w.id left join app_tracks t on t.id = w.track_id
    where x.wave_id is null and w.status = 'live' and length(concat_ws('', w.title, w.caption, w.location, t.title)) > 1 order by w.id desc limit p_limit)
  union all
  (select 'track', t.id, left(concat_ws(' ', t.title, a.name, t.genre, t.mood), 400) from app_tracks t join app_artists a on a.id = t.artist_id left join app_track_vectors x on x.track_id = t.id
    where x.track_id is null and t.published = 1 order by t.id desc limit p_limit)
  limit p_limit;
$$;
create or replace function public.app_vectors_put(p_rows jsonb) returns int language plpgsql set search_path to 'public', 'extensions' as $$
declare n int;
begin
  insert into app_wave_vectors (wave_id, v) select (r->>'id')::bigint, (r->>'v')::halfvec(1024) from jsonb_array_elements(p_rows) r where r->>'kind' = 'wave' on conflict (wave_id) do update set v = excluded.v, made_at = now();
  insert into app_track_vectors (track_id, v) select (r->>'id')::bigint, (r->>'v')::halfvec(1024) from jsonb_array_elements(p_rows) r where r->>'kind' = 'track' on conflict (track_id) do update set v = excluded.v, made_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
-- Songs that go with one: what the same people play counts most, then how close they are in words and artist.
create or replace function public.app_tracks_alike(p_track bigint, p_limit int) returns table (id bigint) language sql stable set search_path to 'public', 'extensions' as $$
  with me as (select v from app_track_vectors where track_id = p_track),
  close as (select x.track_id id, (1 - (x.v <=> (select v from me)))::real s from app_track_vectors x where exists (select 1 from me) and x.track_id <> p_track order by x.v <=> (select v from me) limit 160),
  heard as (select near_id id, score::real s from app_track_near where track_id = p_track order by score desc limit 60),
  both_ as (select id, max(c) c, max(h) h from (select id, s c, 0::real h from close union all select id, 0, s from heard) u group by id),
  ranked as (select b.id, b.c + b.h * 1.5 s, row_number() over (partition by t.artist_id order by b.c + b.h * 1.5 desc) r from both_ b join app_tracks t on t.id = b.id where t.published = 1 and coalesce(t.media_url, '') <> '' and not coalesce(t.private::int = 1, false))
  select id from ranked where r <= greatest(6, p_limit / 3) order by s desc limit p_limit;
$$;
-- Waves for some words: spelled a little differently, or about the same thing.
create or replace function public.app_find_waves(p_q text, p_v text, p_limit int) returns table (id bigint) language sql stable set search_path to 'public', 'extensions' as $$
  with q as (select app_fold(p_q) f),
  said as (select w.id, (case when app_fold(coalesce(w.title,'') || ' ' || coalesce(w.caption,'') || ' ' || coalesce(w.location,'')) like '%' || replace(replace(q.f, '%', ''), '_', '') || '%' then 1.5 else word_similarity(q.f, app_fold(coalesce(w.title,'') || ' ' || coalesce(w.caption,'') || ' ' || coalesce(w.location,''))) end)::real s from app_waves w, q where w.status = 'live' and q.f <> ''),
  meant as (select x.wave_id id, (1 - (x.v <=> p_v::halfvec(1024)))::real s from app_wave_vectors x where p_v is not null order by x.v <=> p_v::halfvec(1024) limit 60),
  u as (select id, s from said where s > 0.45 union all select id, s from meant where s > 0.55)
  select id from u group by id order by max(s) desc, id desc limit p_limit;
$$;
revoke all on function public.app_vectors_missing(int), public.app_vectors_put(jsonb), public.app_tracks_alike(bigint, int), public.app_find_waves(text, text, int) from public, anon, authenticated;
grant execute on function public.app_vectors_missing(int), public.app_vectors_put(jsonb), public.app_tracks_alike(bigint, int), public.app_find_waves(text, text, int) to service_role;
