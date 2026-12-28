-- Whether an account was signed in from a browser or the app, and what's behind each number on its page in the control panel.
alter table public.app_sessions add column if not exists web boolean;

create or replace function public.app_panel_account(p_id bigint) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('email', l.email, 'password', coalesce(l.password_hash, '') <> '', 'born', l.born, 'country', l.country, 'city', l.city, 'created_at', l.created_at, 'username_at', l.username_at,
    'private', coalesce(s.private, false), 'two_step', coalesce(s.two_step, false), 'paused_at', (select paused_at from app_paused where account_id = l.id),
    'phone', (select sub from app_sign_ins where listener_id = l.id and way = 'phone'),
    'ways', coalesce((select jsonb_agg(jsonb_build_object('way', way, 'at', created_at) order by created_at) from app_sign_ins where listener_id = l.id), '[]'::jsonb),
    'seen_at', (select seen_at from app_presence where account_id = l.id),
    'opens', coalesce((select jsonb_agg(jsonb_build_object('came', came_at, 'left', left_at) order by came_at desc) from (select came_at, left_at from app_opens where account_id = l.id order by came_at desc limit 20) o), '[]'::jsonb),
    'phones', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'phone', phone, 'place', place, 'by', made_by, 'web', web) order by created_at desc) from (select created_at, phone, place, made_by, web from app_sessions where listener_id = l.id and expires_at > now() order by created_at desc limit 20) d), '[]'::jsonb),
    'following', (select count(*) from app_people_follows where follower_id = l.id) + (select count(*) from app_follows where listener_id = l.id),
    'plays', (select coalesce(sum(plays), 0) from app_listener_plays where listener_id = l.id), 'played_at', (select max(last_at) from app_listener_plays where listener_id = l.id),
    'likes', (select count(*) from app_wave_likes where account_id = l.id) + (select count(*) from app_likes where listener_id = l.id), 'comments', (select count(*) from app_wave_comments where account_id = l.id),
    'reports', (select count(*) from app_message_reports where reported_id = l.id) + (select count(*) from app_wave_reports r join app_waves w on w.id = r.wave_id where w.account_id = l.id),
    'tickets', (select count(*) from tickets where listener_id = l.id))
  from app_listeners l left join app_wave_settings s on s.account_id = l.id where l.id = p_id
$$;

-- One page of what an account played, follows, liked or wrote, of the reports against it or of its tickets, newest first.
-- A wave that isn't public is only said to be there: not its words, its picture or what was written under it.
create or replace function public.app_panel_account_list(p_id bigint, p_kind text, p_from integer default 0, p_most integer default 51) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare out jsonb; n int := least(greatest(coalesce(p_most, 51), 1), 101); f int := greatest(coalesce(p_from, 0), 0);
begin
  if p_kind = 'listens' then
    select jsonb_agg(to_jsonb(x) order by at desc, ref desc) into out from (select 'song' as kind, t.id as ref, p.last_at as at, p.plays as n, t.title, a.name as under, t.artwork_url as art from app_listener_plays p join app_tracks t on t.id = p.track_id left join app_artists a on a.id = t.artist_id where p.listener_id = p_id order by p.last_at desc, t.id desc limit n offset f) x;
  elsif p_kind = 'following' then
    select jsonb_agg(to_jsonb(x) order by at desc, kind, ref desc) into out from (select * from (
      select 'person' as kind, followee_id as ref, created_at as at, followee_id as account, null::text as title, null::text as art from app_people_follows where follower_id = p_id
      union all select 'artist', a.id, g.created_at, a.account_id, a.name, a.avatar_url from app_follows g join app_artists a on a.id = g.artist_id where g.listener_id = p_id) u order by at desc, kind, ref desc limit n offset f) x;
  elsif p_kind in ('likes', 'comments', 'reports') then
    with u as (
      select 'wave' as kind, wave_id as ref, wave_id as wave, created_at as at, null::text as text, null::text as reason, null::boolean as handled from app_wave_likes where p_kind = 'likes' and account_id = p_id
      union all select 'song', item_id, null, created_at, null, null, null from app_likes where p_kind = 'likes' and listener_id = p_id
      union all select 'comment', id, wave_id, created_at, body, null, null from app_wave_comments where p_kind = 'comments' and account_id = p_id
      union all select 'report', r.id, r.wave_id, r.created_at, null, r.reason, r.handled from app_wave_reports r join app_waves w on w.id = r.wave_id where p_kind = 'reports' and w.account_id = p_id
      union all select 'chat', id, null, created_at, null, array_to_string(reasons, ','), handled from app_message_reports where p_kind = 'reports' and reported_id = p_id),
    page as (select * from u order by at desc, kind, ref desc limit n offset f)
    select jsonb_agg(jsonb_build_object('kind', p.kind, 'ref', p.ref, 'at', p.at, 'reason', p.reason, 'handled', p.handled, 'wave', p.wave, 'account', w.account_id, 'open', s.seen, 'live', coalesce(w.status = 'live', false),
      'title', t.title, 'under', a.name, 'art', case when p.kind = 'song' then t.artwork_url when s.seen then coalesce(nullif(w.poster_path, ''), case when w.kind = 'photo' then w.video_path end) end,
      'text', case when p.wave is null or s.seen then coalesce(nullif(p.text, ''), nullif(w.title, ''), w.caption) end) order by p.at desc, p.kind, p.ref desc) into out
    from page p left join app_waves w on w.id = p.wave left join app_tracks t on p.kind = 'song' and t.id = p.ref left join app_artists a on a.id = t.artist_id
      cross join lateral (select coalesce(w.removed_at is null and coalesce(w.visibility, 'everyone') not in ('me', 'friends', 'direct') and w.status <> 'hidden', false) as seen) s;
  elsif p_kind = 'tickets' then
    select jsonb_agg(to_jsonb(x) order by at desc, ref desc) into out from (select 'ticket' as kind, id as ref, created_at as at, status, left(message, 200) as text from tickets where listener_id = p_id order by created_at desc, id desc limit n offset f) x;
  end if;
  return coalesce(out, '[]'::jsonb);
end $$;
revoke all on function public.app_panel_account(bigint), public.app_panel_account_list(bigint, text, integer, integer) from public, anon, authenticated;
grant execute on function public.app_panel_account(bigint), public.app_panel_account_list(bigint, text, integer, integer) to service_role;
