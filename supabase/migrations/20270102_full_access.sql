-- What the app's own account (19) may do to anyone's account from its three dots. Who asks is checked here too, each time,
-- by the number; what's done and its line in the log are one step.
create table if not exists public.app_full_holds (   -- hidden by it: only it brings these back
  kind text not null check (kind in ('person', 'artist', 'track', 'wave', 'story', 'comment')),
  ref bigint not null,
  was jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (kind, ref)
);
create table if not exists public.app_full_log (
  id bigint generated always as identity primary key,
  actor_id bigint not null,
  kind text not null,
  ref bigint not null,
  account_id bigint,           -- whose it is
  act text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists app_full_log_ref on public.app_full_log (kind, ref, id desc);
alter table public.app_full_holds enable row level security;
alter table public.app_full_log enable row level security;
revoke all on public.app_full_holds, public.app_full_log from public, anon, authenticated;
grant select, insert, update, delete on public.app_full_holds, public.app_full_log to service_role;

-- The app's own account and the owner's are never hidden, banned or deleted from there.
create or replace function public.app_full_safe(p_account bigint) returns boolean language sql stable set search_path = public as $$
  select p_account = 19 or exists (select 1 from app_listeners where id = p_account and (owner_account or id = 6))
$$;

create or replace function public.app_full_note(p_actor bigint, p_kind text, p_ref bigint, p_account bigint, p_act text, p_detail jsonb default '{}') returns void
language plpgsql set search_path = public as $$
begin
  if p_actor is distinct from 19 then raise exception 'not allowed'; end if;
  insert into app_full_log (actor_id, kind, ref, account_id, act, detail) values (p_actor, p_kind, p_ref, p_account, p_act, coalesce(p_detail, '{}'));
  insert into studio_activity (action, entity, entity_id, detail, created_at) values (p_act, 'official · ' || p_kind, p_ref::text,
    left('@LuKaWaves → ' || p_kind || ' ' || p_ref || coalesce(' · ' || (select nullif(name, '') from app_listeners where id = p_account), '') || case when p_detail ? 'reason' then ' · ' || (p_detail->>'reason') else '' end, 300),
    to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'));
end $$;

create or replace function public.app_full_person(p_actor bigint, p_target bigint, p_act text, p_reason text default '') returns text
language plpgsql set search_path = public as $$
declare who app_listeners%rowtype; said text := 'ok'; held app_full_holds%rowtype;
begin
  if p_actor is distinct from 19 or exists (select 1 from app_listeners where id = p_actor and locked is not null) then return 'no'; end if;
  select * into who from app_listeners where id = p_target for update;
  if not found then return 'gone'; end if;
  if p_act in ('ban', 'hide', 'delete') and app_full_safe(p_target) then return 'no'; end if;
  if p_target = 19 then return 'no'; end if;
  if p_act in ('ban', 'unban', 'verify', 'unverify', 'label', 'unlabel') then
    if p_act = 'ban' and coalesce(p_reason, '') = '' then return 'reason'; end if;
    said := app_power_do(p_actor, p_target, p_act, left(coalesce(p_reason, ''), 60));
  elsif p_act in ('special', 'unspecial') then
    perform app_set_special_access(p_target, p_act = 'special');
  elsif p_act = 'hide' then
    -- Not there for anyone else, still signed in, and only 'show' brings it back.
    insert into app_full_holds (kind, ref, was) values ('person', p_target,
      jsonb_build_object('paused', who.locked is distinct from 'ban' and exists (select 1 from app_paused where account_id = p_target))) on conflict do nothing;
    if not found then return 'same'; end if;
    insert into app_paused (account_id, paused_at) values (p_target, now()) on conflict do nothing;
  elsif p_act = 'show' then
    delete from app_full_holds where kind = 'person' and ref = p_target returning * into held;
    if not found then return 'same'; end if;
    if not coalesce((held.was->>'paused')::boolean, false) then
      if who.locked = 'ban' then -- lifted later, it's back whole
        update app_power_log set was = was - 'paused' where id = (select max(id) from app_power_log where target_id = p_target and act = 'ban');
      else delete from app_paused where account_id = p_target; end if;
    end if;
  elsif p_act = 'delete' then
    perform app_full_note(p_actor, 'person', p_target, p_target, 'delete', jsonb_build_object('name', who.name, 'username', who.username));
    delete from app_full_holds where kind = 'person' and ref = p_target;
    perform app_delete_account(p_target);
    return 'ok';
  else return 'no'; end if;
  if said = 'ok' then perform app_full_note(p_actor, 'person', p_target, p_target, p_act, case when coalesce(p_reason, '') = '' then '{}'::jsonb else jsonb_build_object('reason', left(p_reason, 60)) end); end if;
  return said;
end $$;

-- Hidden stays hidden: signing in again (or lifting a ban) doesn't bring it back.
create or replace function public.app_full_keep_paused() returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from app_full_holds where kind = 'person' and ref = old.account_id) and exists (select 1 from app_listeners where id = old.account_id) then return null; end if;
  return old;
end $$;
drop trigger if exists app_full_keep_paused on public.app_paused;
create trigger app_full_keep_paused before delete on public.app_paused for each row execute function public.app_full_keep_paused();

do $do$ declare f text; begin
  foreach f in array array['app_full_safe(bigint)', 'app_full_note(bigint,text,bigint,bigint,text,jsonb)', 'app_full_person(bigint,bigint,text,text)', 'app_full_keep_paused()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $do$;
