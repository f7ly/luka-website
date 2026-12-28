-- The control panel inside the app: who waits for an answer is kept on the ticket itself, its lists come a page at a time,
-- a song is found by its title or its artist however it's written, and counting songs is done where they are.

-- A ticket: whether it waits, and what was said last. Kept by the database, whoever writes to it.
alter table public.tickets add column if not exists waiting boolean not null default false, add column if not exists last_text text not null default '', add column if not exists last_at text;
create or replace function public.app_ticket_last() returns trigger language plpgsql set search_path = public as $$
declare said jsonb := '[]'::jsonb; l jsonb; who text;
begin
  begin said := coalesce(nullif(new.user_replies, '')::jsonb, '[]'::jsonb); exception when others then said := '[]'::jsonb; end;
  if jsonb_typeof(said) = 'array' then l := said -> -1; end if;
  if jsonb_typeof(l) is distinct from 'object' then l := null; end if;
  who := coalesce(l ->> 'sender', '');
  new.waiting := case when coalesce(new.status, '') = 'closed' then false when l is null then coalesce(new.admin_reply, '') = ''
    else not (who in ('admin', 'ai') or coalesce(l ->> 'type', '') = 'admin') or (coalesce(new.ai_handoff, false) and who = 'ai') end;
  new.last_text := left(case when l is null then coalesce(nullif(new.admin_reply, ''), new.message, '') when coalesce(l ->> 'message', '') <> '' then l ->> 'message' when coalesce(l ->> 'image_url', '') <> '' then '🖼' else coalesce(new.message, '') end, 200);
  new.last_at := coalesce(l ->> 'at', l ->> 'created_at', nullif(new.admin_reply_at, ''), new.created_at);
  return new;
end $$;
create or replace trigger ticket_last before insert or update of status, message, admin_reply, admin_reply_at, user_replies, ai_handoff on public.tickets for each row execute function public.app_ticket_last();
update public.tickets set status = status;
create index if not exists tickets_waiting on public.tickets (updated_at desc, id desc) where waiting;
create index if not exists tickets_answered on public.tickets (updated_at desc, id desc) where not waiting and status <> 'closed';
create index if not exists tickets_closed on public.tickets (updated_at desc, id desc) where status = 'closed';

-- A page of them, without what was said in each (that's read when one is opened).
create or replace function public.app_panel_tickets(p_kind text default 'waiting', p_most integer default 50) returns jsonb language sql stable security definer set search_path = public as $$
  with page as (
    (select * from tickets where p_kind = 'waiting' and waiting order by updated_at desc, id desc limit least(greatest(p_most, 1), 500) + 1)
    union all (select * from tickets where p_kind = 'answered' and not waiting and status <> 'closed' order by updated_at desc, id desc limit least(greatest(p_most, 1), 500) + 1)
    union all (select * from tickets where p_kind = 'closed' and status = 'closed' order by updated_at desc, id desc limit least(greatest(p_most, 1), 500) + 1))
  select jsonb_build_object('waiting', (select count(*) from tickets where waiting),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'status', p.status, 'text', p.last_text, 'at', p.last_at, 'account', p.listener_id) order by p.updated_at desc, p.id desc) from page p), '[]'::jsonb))
$$;

-- Songs: every word written is in the title or the artist's name; the closest titles first, then the newest.
create or replace function public.app_panel_songs(p_q text default '', p_state text default '', p_artist bigint default null, p_from integer default 0, p_most integer default 51) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare q text := app_fold(p_q); words text[]; long text; near bigint[]; cond text := ''; out jsonb;
begin
  words := array(select w from unnest(string_to_array(q, ' ')) w where w <> '' order by length(w) desc limit 6); long := words[1];
  cond := case when p_artist is not null then ' and t.artist_id = $1' else ' and (t.artist_id is null or a.removed is not true)' end
    || case p_state when 'on' then ' and t.published = 1' when 'draft' then ' and t.published = 0' when 'file' then $q$ and t.published = 1 and coalesce(t.media_url, '') = '' and t.youtube_id <> ''$q$ else '' end;
  if long is not null then
    near := array(select id from app_artists where app_fold(name) like '%' || long || '%');
    -- Three letters and more are looked up in the index of words; fewer are read through as they are.
    cond := cond || case when length(long) >= 3 then $q$ and (app_fold(t.title) like '%' || $2 || '%' or t.artist_id = any($3))$q$ else $q$ and (t.title ilike '%' || $2 || '%' or t.artist_id = any($3))$q$ end;
    if array_length(words, 1) > 1 then cond := cond || $q$ and not exists (select 1 from unnest($4) w where app_fold(t.title) not like '%' || w || '%' and app_fold(coalesce(a.name, '')) not like '%' || w || '%')$q$; end if;
  end if;
  execute 'with found as (select t.id, t.title, t.artist_id, t.artwork_url, t.published, coalesce(t.media_url, '''') <> '''' as file, a.name'
    || case when long is null then ', 0 as far' else $q$, case when app_fold(t.title) = $5 then 0 when app_fold(t.title) like $5 || '%' then 1 when app_fold(t.title) like '% ' || $5 || '%' then 2 when app_fold(t.title) like '%' || $5 || '%' then 3 else 4 end as far$q$ end
    || ' from app_tracks t left join app_artists a on a.id = t.artist_id where true' || cond || ' order by far, t.id desc limit $6 offset $7)
    select coalesce(jsonb_agg(jsonb_build_object(''id'', id, ''title'', title, ''artist_id'', artist_id, ''artist'', coalesce(name, ''''), ''art'', artwork_url, ''published'', published, ''file'', file) order by far, id desc), ''[]''::jsonb) from found'
    into out using p_artist, long, near, words, q, least(greatest(p_most, 1), 101), greatest(p_from, 0);
  return out;
end $$;
create index if not exists app_tracks_drafts on public.app_tracks (created_at desc) where published = 0;
create index if not exists app_track_listens_day on public.app_track_listens (day, track_id);

-- How far each artist's songs are, counted here instead of sending every song to be counted.
create or replace function public.app_panel_sound() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (select artist_id as id, count(*) as tracks, count(*) filter (where published = 1) as live,
    count(*) filter (where published = 1 and coalesce(media_url, '') <> '') as ready,
    count(*) filter (where published = 1 and coalesce(media_url, '') = '' and coalesce(audio_tries, 0) < 3) as waiting,
    count(*) filter (where published = 1 and coalesce(media_url, '') = '' and audio_tries >= 3) as failed
    from app_tracks where artist_id is not null group by artist_id) x
$$;

revoke all on function public.app_ticket_last(), public.app_panel_tickets(text, integer), public.app_panel_songs(text, text, bigint, integer, integer), public.app_panel_sound() from public, anon, authenticated;
grant execute on function public.app_panel_tickets(text, integer), public.app_panel_songs(text, text, bigint, integer, integer), public.app_panel_sound() to service_role;
