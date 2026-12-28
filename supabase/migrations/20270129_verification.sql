-- Asking to be verified. The picture of someone's ID is kept only until there's a decision, in the closed room; what's
-- read from it is never kept, only whether their age was confirmed.
create table if not exists public.app_verify_requests (
  id bigint generated always as identity primary key,
  account_id bigint not null references public.app_listeners(id) on delete cascade,
  kind text not null default 'ask' check (kind in ('ask', 'renamed')),
  status text not null default 'open' check (status in ('open', 'yes', 'no', 'withdrawn')),
  links jsonb not null default '{}'::jsonb,       -- { youtube, tiktok, instagram, spotify }
  id_kind text check (id_kind in ('national', 'residence', 'passport', 'licence')),
  id_path text,                                   -- gone the moment there's a decision
  age_ok boolean not null default false,
  was jsonb,                                      -- a verified account that changed its name: how it was
  reason text, words text,
  fix text[] not null default '{}',               -- what has to be sent again: id, links
  again_at timestamptz,                           -- when they may ask again
  remind boolean not null default false, reminded_at timestamptz,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index if not exists app_verify_one_open on public.app_verify_requests (account_id) where status = 'open';
create index if not exists app_verify_requests_account on public.app_verify_requests (account_id, id desc);
create index if not exists app_verify_requests_remind on public.app_verify_requests (again_at) where remind and reminded_at is null;

-- Every ID picture there is, from before it's sent up until it's deleted: none can be forgotten in storage.
create table if not exists public.app_verify_files (
  path text primary key,
  made_at timestamptz not null default now(),
  gone_at timestamptz                             -- to be deleted now
);
create index if not exists app_verify_files_gone on public.app_verify_files (made_at);

-- Who did what, and when: each decision, and each time an ID picture was opened.
create table if not exists public.app_verify_log (
  id bigint generated always as identity primary key,
  account_id bigint not null references public.app_listeners(id) on delete cascade,
  request_id bigint references public.app_verify_requests(id) on delete cascade,
  act text not null check (act in ('sent', 'opened', 'read', 'yes', 'no', 'withdrawn', 'renamed', 'kept', 'taken', 'late')),
  by_who text not null default '',
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists app_verify_log_account on public.app_verify_log (account_id);
create index if not exists app_verify_log_request on public.app_verify_log (request_id);

alter table public.app_verify_requests enable row level security;
alter table public.app_verify_files enable row level security;
alter table public.app_verify_log enable row level security;
revoke all on public.app_verify_requests, public.app_verify_files, public.app_verify_log from public, anon, authenticated;
grant select, insert, update, delete on public.app_verify_requests, public.app_verify_files, public.app_verify_log to service_role;

-- The request let go of its picture (a decision, taken back, or the account deleted): it's to be deleted now.
create or replace function public.app_verify_file_gone() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if old.id_path is not null and (tg_op = 'DELETE' or new.id_path is distinct from old.id_path) then
    insert into app_verify_files (path, gone_at) values (old.id_path, now()) on conflict (path) do update set gone_at = now();
  end if;
  return null;
end $$;
drop trigger if exists app_verify_file_gone on public.app_verify_requests;
create trigger app_verify_file_gone after delete or update of id_path on public.app_verify_requests for each row execute function public.app_verify_file_gone();

-- The pictures to delete now: let go of, never attached to a request, or two weeks old with no decision.
create or replace function public.app_verify_files_due() returns setof text language sql stable security definer set search_path to 'public' as $$
  select f.path from app_verify_files f
  where f.gone_at is not null or f.made_at < now() - interval '14 days'
    or (f.made_at < now() - interval '15 minutes' and not exists (select 1 from app_verify_requests r where r.id_path = f.path))
  order by f.made_at limit 50;
$$;

-- A verified account that changes its name or @username is looked at again. The owner's own and the app's own aren't.
create or replace function public.app_verify_renamed() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare who bigint; o jsonb := to_jsonb(old); n jsonb := to_jsonb(new); k text; other boolean := false; one bigint;
begin
  if coalesce(old.verified, 0) not between 1 and 3 or coalesce(new.verified, 0) not between 1 and 3 then return null; end if;
  if tg_table_name = 'app_artists' then
    who := (n ->> 'account_id')::bigint;
    if who is null or coalesce((n ->> 'owner')::int, 0) <> 0 or coalesce((n ->> 'listener_page')::int, 0) <> 0 then return null; end if;
  else who := (n ->> 'id')::bigint; end if;
  foreach k in array array['name', 'username', 'wave_name', 'wave_username'] loop
    -- (Written for the first time, or in other capitals, isn't another name.)
    if coalesce(o ->> k, '') <> '' and lower(o ->> k) is distinct from lower(n ->> k) then other := true; end if;
  end loop;
  if not other or not exists (select 1 from app_listeners where id = who and owner_account is not true and coalesce(verified, 0) < 4) then return null; end if;
  insert into app_verify_requests (account_id, kind, was) values (who, 'renamed',
      jsonb_build_object('name', coalesce(nullif(o ->> 'wave_name', ''), o ->> 'name'), 'username', coalesce(nullif(o ->> 'wave_username', ''), o ->> 'username')))
    on conflict (account_id) where status = 'open' do nothing returning id into one;
  if one is not null then insert into app_verify_log (account_id, request_id, act) values (who, one, 'renamed'); end if;
  return null;
end $$;
drop trigger if exists app_verify_renamed on public.app_listeners;
create trigger app_verify_renamed after update of name, username on public.app_listeners for each row execute function public.app_verify_renamed();
drop trigger if exists app_verify_renamed on public.app_artists;
create trigger app_verify_renamed after update of name, username, wave_name, wave_username on public.app_artists for each row execute function public.app_verify_renamed();

-- LuKa Studio, the owner alone: the mark taken off, whatever its colour. How it was is kept, so it can be put back as it was.
create or replace function public.app_verify_take(p_account bigint, p_reason text) returns text language plpgsql security definer set search_path to 'public' as $$
declare who app_listeners%rowtype; was jsonb; line bigint;
begin
  select * into who from app_listeners where id = p_account for update;
  if not found then return 'gone'; end if;
  if who.owner_account or who.verified = 4 then return 'mark'; end if;
  select jsonb_build_object('person', who.verified, 'pages', coalesce(jsonb_object_agg(id::text, verified), '{}'::jsonb)) into was from app_artists where account_id = p_account and listener_page = 0;
  if coalesce(who.verified, 0) = 0 and not exists (select 1 from app_artists where account_id = p_account and listener_page = 0 and verified > 0) then return 'same'; end if;
  update app_listeners set verified = 0 where id = p_account;
  update app_artists set verified = 0 where account_id = p_account and listener_page = 0;
  insert into studio_activity (action, entity, entity_id, detail, created_at) values ('took back', 'app account', p_account::text,
    left('LuKa Studio → ' || left(who.name, 80) || coalesce(' (@' || nullif(who.username, '') || ')', '') || ' · Blue badge' || case when coalesce(p_reason, '') <> '' then ' · ' || p_reason else '' end, 240),
    to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')) returning id into line;
  insert into app_power_log (actor_id, target_id, act, reason, was, activity_id) values (null, p_account, 'unverify', left(coalesce(p_reason, ''), 60), was, line);
  return 'ok';
end $$;

revoke all on function public.app_verify_file_gone(), public.app_verify_files_due(), public.app_verify_renamed(), public.app_verify_take(bigint, text) from public, anon, authenticated;
grant execute on function public.app_verify_file_gone(), public.app_verify_files_due(), public.app_verify_renamed(), public.app_verify_take(bigint, text) to service_role;

-- Reports about accounts can be closed once they've been looked at.
alter table public.app_message_reports add column if not exists handled boolean not null default false;
