-- When an account opens the app and when it leaves: kept from the minute-by-minute "here" it already sends, for 90 days.
create table if not exists public.app_opens (id bigint generated always as identity primary key, account_id bigint not null references public.app_listeners(id) on delete cascade, came_at timestamptz not null default now(), left_at timestamptz not null default now());
create index if not exists app_opens_account on public.app_opens (account_id, came_at desc);
create index if not exists app_opens_old on public.app_opens (came_at);
alter table public.app_opens enable row level security;
revoke all on public.app_opens from public, anon, authenticated;
grant select, insert, update, delete on public.app_opens to service_role;

-- Three minutes without a word and it had left; the next one is another visit.
create or replace function public.app_opens_note() returns trigger language plpgsql security definer set search_path = public as $$
declare one bigint;
begin
  select id into one from app_opens where account_id = new.account_id and left_at > new.seen_at - interval '3 minutes' order by came_at desc limit 1;
  if one is null then insert into app_opens (account_id, came_at, left_at) values (new.account_id, new.seen_at, new.seen_at);
  else update app_opens set left_at = greatest(left_at, new.seen_at) where id = one; end if;
  return null;
end $$;
create or replace trigger opens_note after insert or update of seen_at on public.app_presence for each row execute function public.app_opens_note();

-- Everything about one account in one go, for the owner's own page of it in the control panel.
create or replace function public.app_panel_account(p_id bigint) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('email', l.email, 'password', coalesce(l.password_hash, '') <> '', 'born', l.born, 'country', l.country, 'city', l.city, 'created_at', l.created_at, 'username_at', l.username_at,
    'private', coalesce(s.private, false), 'two_step', coalesce(s.two_step, false), 'paused_at', (select paused_at from app_paused where account_id = l.id),
    'phone', (select sub from app_sign_ins where listener_id = l.id and way = 'phone'),
    'ways', coalesce((select jsonb_agg(jsonb_build_object('way', way, 'at', created_at) order by created_at) from app_sign_ins where listener_id = l.id), '[]'::jsonb),
    'seen_at', (select seen_at from app_presence where account_id = l.id),
    'opens', coalesce((select jsonb_agg(jsonb_build_object('came', came_at, 'left', left_at) order by came_at desc) from (select came_at, left_at from app_opens where account_id = l.id order by came_at desc limit 20) o), '[]'::jsonb),
    'phones', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'phone', phone, 'place', place, 'by', made_by) order by created_at desc) from (select created_at, phone, place, made_by from app_sessions where listener_id = l.id and expires_at > now() order by created_at desc limit 20) d), '[]'::jsonb),
    'following', (select count(*) from app_people_follows where follower_id = l.id) + (select count(*) from app_follows where listener_id = l.id),
    'plays', (select coalesce(sum(plays), 0) from app_listener_plays where listener_id = l.id), 'played_at', (select max(last_at) from app_listener_plays where listener_id = l.id),
    'likes', (select count(*) from app_wave_likes where account_id = l.id) + (select count(*) from app_likes where listener_id = l.id), 'comments', (select count(*) from app_wave_comments where account_id = l.id),
    'reports', (select count(*) from app_message_reports where reported_id = l.id) + (select count(*) from app_wave_reports r join app_waves w on w.id = r.wave_id where w.account_id = l.id),
    'tickets', (select count(*) from tickets where listener_id = l.id))
  from app_listeners l left join app_wave_settings s on s.account_id = l.id where l.id = p_id
$$;
revoke all on function public.app_opens_note(), public.app_panel_account(bigint) from public, anon, authenticated;
grant execute on function public.app_panel_account(bigint) to service_role;
