-- What Special Access may do from someone's profile: ban, the blue mark, and the Artist label. Every rule is here,
-- in one step with the change itself; LuKa Studio turns each one off, sees each one in the activity log and undoes it.
alter table public.app_special_access add column if not exists can_ban boolean not null default true;
alter table public.app_special_access add column if not exists can_verify boolean not null default true;
alter table public.app_special_access add column if not exists can_label boolean not null default true;

-- The Artist label given (or hidden) by hand. A look only: nothing is allowed because of it.
create table if not exists public.app_artist_labels (
  account_id bigint primary key references public.app_listeners(id) on delete cascade,
  shown boolean not null
);
create table if not exists public.app_power_log (
  id bigint generated always as identity primary key,
  actor_id bigint,             -- who did it (nobody: LuKa Studio)
  target_id bigint not null,
  act text not null check (act in ('ban','unban','verify','unverify','label','unlabel')),
  reason text not null default '',
  was jsonb not null default '{}'::jsonb, -- how it was before
  activity_id bigint,          -- its line in the activity log
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
create index if not exists app_power_log_actor on public.app_power_log (actor_id, created_at) where act = 'ban';
create index if not exists app_power_log_target on public.app_power_log (target_id, id desc);
create index if not exists app_power_log_activity on public.app_power_log (activity_id);
alter table public.app_artist_labels enable row level security;
alter table public.app_power_log enable row level security;
revoke all on public.app_artist_labels, public.app_power_log from public, anon, authenticated;
grant select, insert, update, delete on public.app_artist_labels, public.app_power_log to service_role;

-- Does one of them, whoever asked: the rules are checked by the two functions below.
create or replace function public.app_power_do(p_actor bigint, p_target bigint, p_act text, p_reason text, p_was jsonb default null) returns text
language plpgsql set search_path = public as $$
declare who app_listeners%rowtype; was jsonb := '{}'; line bigint; actor text;
begin
  select * into who from app_listeners where id = p_target for update;
  if not found then return 'gone'; end if;
  if p_act = 'ban' then
    if who.locked = 'ban' then return 'same'; end if;
    was := jsonb_build_object('locked', who.locked, 'paused', (select paused_at from app_paused where account_id = p_target));
    -- Put back by an undo: as it was before the first ban.
    if p_was ? 'paused' then was := p_was; end if;
    update app_listeners set locked = 'ban' where id = p_target;
    insert into app_paused (account_id, paused_at) values (p_target, now()) on conflict do nothing;
  elsif p_act = 'unban' then
    if who.locked is distinct from 'ban' then return 'same'; end if;
    select l.was into was from app_power_log l where l.target_id = p_target and l.act = 'ban' order by l.id desc limit 1;
    was := coalesce(was, '{}');
    update app_listeners set locked = was->>'locked' where id = p_target;
    if was->>'paused' is null then delete from app_paused where account_id = p_target;
    else update app_paused set paused_at = (was->>'paused')::timestamptz where account_id = p_target; end if;
  elsif p_act in ('verify', 'unverify') then
    -- The owner's, the pink and the black marks aren't given or taken from here.
    if who.verified > 1 or exists (select 1 from app_artists where account_id = p_target and (owner = 1 or verified > 1)) then return 'mark'; end if;
    select jsonb_build_object('person', who.verified, 'pages', coalesce(jsonb_object_agg(id::text, verified), '{}'::jsonb)) into was from app_artists where account_id = p_target and listener_page = 0;
    if p_was ? 'person' then
      update app_listeners set verified = (p_was->>'person')::smallint where id = p_target;
      update app_artists set verified = (p_was->'pages'->>(id::text))::smallint where account_id = p_target and p_was->'pages' ? (id::text);
    else
      update app_listeners set verified = case when p_act = 'verify' then 1 else 0 end where id = p_target;
      update app_artists set verified = case when p_act = 'verify' then 1 else 0 end where account_id = p_target and listener_page = 0;
    end if;
  elsif p_act in ('label', 'unlabel') then
    was := jsonb_build_object('shown', (select shown from app_artist_labels where account_id = p_target));
    if p_was ? 'shown' and p_was->>'shown' is null then delete from app_artist_labels where account_id = p_target;
    else insert into app_artist_labels (account_id, shown) values (p_target, coalesce((p_was->>'shown')::boolean, p_act = 'label')) on conflict (account_id) do update set shown = excluded.shown; end if;
  else return 'no'; end if;
  actor := case when p_actor is null then 'LuKa Studio' else coalesce((select '@' || coalesce(nullif(l.username, ''), (select a.username from app_artists a where a.account_id = l.id and a.listener_page = 0 order by a.id limit 1), l.name) from app_listeners l where l.id = p_actor), 'Someone') end;
  insert into studio_activity (action, entity, entity_id, detail, created_at) values (
    case p_act when 'ban' then 'banned' when 'unban' then 'unbanned' when 'verify' then 'gave' when 'label' then 'gave' else 'took back' end,
    'app account', p_target::text,
    left(actor || ' → ' || left(who.name, 80) || coalesce(' (@' || nullif(who.username, '') || ')', '') || ' · ' || case when p_act in ('ban','unban') then 'Ban' when p_act in ('verify','unverify') then 'Blue badge' else 'Artist label' end || case when p_reason <> '' then ' · ' || p_reason else '' end, 240),
    to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')) returning id into line;
  insert into app_power_log (actor_id, target_id, act, reason, was, activity_id) values (p_actor, p_target, p_act, p_reason, was, line);
  return 'ok';
end $$;

-- From a profile in the app.
create or replace function public.app_power_act(p_actor bigint, p_target bigint, p_act text, p_reason text default '') returns text
language plpgsql set search_path = public as $$
declare mine app_special_access%rowtype; me app_listeners%rowtype;
begin
  -- One at a time for each person, so the day's limit can't be slipped past.
  select * into mine from app_special_access where account_id = p_actor for update;
  if not found then return 'no'; end if;
  select * into me from app_listeners where id = p_actor;
  if me.locked is not null or p_actor = p_target then return 'no'; end if;
  if not (case when p_act in ('ban','unban') then mine.can_ban when p_act in ('verify','unverify') then mine.can_verify when p_act in ('label','unlabel') then mine.can_label else false end) then return 'no'; end if;
  if not me.owner_account and exists (select 1 from app_listeners l where l.id = p_target and (l.owner_account or exists (select 1 from app_special_access s where s.account_id = l.id))) then return 'no'; end if;
  if p_act = 'ban' then
    if coalesce(p_reason, '') = '' then return 'reason'; end if;
    if not me.owner_account and (select count(*) from app_power_log where actor_id = p_actor and act = 'ban' and created_at > now() - interval '1 day') >= 10 then return 'limit'; end if;
  end if;
  return app_power_do(p_actor, p_target, p_act, left(coalesce(p_reason, ''), 60));
end $$;

-- From LuKa Studio, the owner alone: takes one back, unless something newer changed the same thing.
create or replace function public.app_power_undo(p_id bigint) returns text
language plpgsql set search_path = public as $$
declare l app_power_log%rowtype; back text; said text;
begin
  select * into l from app_power_log where id = p_id for update;
  if not found then return 'gone'; end if;
  if l.undone_at is not null then return 'same'; end if;
  back := (jsonb_build_object('ban','unban','unban','ban','verify','unverify','unverify','verify','label','unlabel','unlabel','label'))->>l.act;
  if exists (select 1 from app_power_log n where n.target_id = l.target_id and n.id > l.id and n.act in (l.act, back)) then return 'newer'; end if;
  said := app_power_do(null, l.target_id, back, 'Undo', l.was);
  if said in ('ok', 'same') then update app_power_log set undone_at = now() where id = p_id; end if;
  return said;
end $$;

create or replace function public.app_set_power(p_account bigint, p_power text, p_on boolean) returns boolean
language plpgsql set search_path = public as $$
begin
  if p_power not in ('ban', 'verify', 'label') then return null; end if;
  update app_special_access set can_ban = case when p_power = 'ban' then p_on else can_ban end, can_verify = case when p_power = 'verify' then p_on else can_verify end,
    can_label = case when p_power = 'label' then p_on else can_label end where account_id = p_account;
  if not found then return null; end if;
  insert into studio_activity (action, entity, entity_id, detail, created_at) values (case when p_on then 'turned on' else 'turned off' end, 'special access', p_account::text,
    'Special Access: ' || (select left(name, 120) from app_listeners where id = p_account) || ' · ' || case p_power when 'ban' then 'Ban' when 'verify' then 'Blue badge' else 'Artist label' end, to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'));
  return p_on;
end $$;

-- The black mark beside a name in the lists the database writes itself.
create or replace function public.app_badge(p_verified integer, p_owner integer default 0) returns jsonb language sql immutable set search_path = public as $$
  select case coalesce(p_verified, 0) when 2 then '"pink"'::jsonb when 3 then '"black"'::jsonb else to_jsonb(coalesce(p_verified, 0) = 1 or coalesce(p_owner, 0) = 1) end
$$;

revoke execute on function public.app_power_do(bigint, bigint, text, text, jsonb), public.app_power_act(bigint, bigint, text, text), public.app_power_undo(bigint), public.app_set_power(bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.app_power_do(bigint, bigint, text, text, jsonb), public.app_power_act(bigint, bigint, text, text), public.app_power_undo(bigint), public.app_set_power(bigint, text, boolean) to service_role;
