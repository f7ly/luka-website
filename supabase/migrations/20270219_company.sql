-- Companies (record labels): "Company" under the name, and a note as their mark, as music channels have elsewhere (verified = 5).
-- Given by the owner in LuKa Studio, or by the app's own account from someone's three dots. What the marks were is kept, and comes back.
create table if not exists public.app_companies (
  account_id bigint primary key references public.app_listeners(id) on delete cascade,
  marks jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
-- Usernames kept for who they belong to: nobody takes one, however it's written (dots, underscores, numbers after it).
create table if not exists public.app_held_names (
  name text primary key check (name ~ '^[a-z0-9]+$'),
  whose text not null default '',
  account_id bigint references public.app_listeners(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.app_companies enable row level security;
alter table public.app_held_names enable row level security;
revoke all on public.app_companies, public.app_held_names from public, anon, authenticated;
grant select, insert, update, delete on public.app_companies, public.app_held_names to service_role;

create or replace function public.app_badge(p_verified integer, p_owner integer default 0) returns jsonb language sql immutable set search_path = public as $$
  select case coalesce(p_verified, 0) when 2 then '"pink"'::jsonb when 3 then '"black"'::jsonb when 4 then '"official"'::jsonb when 5 then '"music"'::jsonb else to_jsonb(coalesce(p_verified, 0) = 1 or coalesce(p_owner, 0) = 1) end
$$;

create or replace function public.app_set_company(p_account bigint, p_on boolean, p_by text default 'LuKa Studio') returns text
language plpgsql set search_path = public as $$
declare who app_listeners%rowtype; was jsonb;
begin
  select * into who from app_listeners where id = p_account for update;
  if not found then return 'gone'; end if;
  if p_on then
    if p_account = 19 or who.owner_account or who.locked is not null or exists (select 1 from app_special_access where account_id = p_account) then return 'no'; end if;
    insert into app_companies (account_id, marks) values (p_account, jsonb_build_object('person', who.verified,
      'pages', coalesce((select jsonb_object_agg(id::text, verified) from app_artists where account_id = p_account and owner = 0), '{}'::jsonb))) on conflict do nothing;
    if not found then return 'same'; end if;
    update app_listeners set verified = 5 where id = p_account;
    update app_artists set verified = 5 where account_id = p_account and owner = 0;
  else
    delete from app_companies where account_id = p_account returning marks into was;
    if not found then return 'same'; end if;
    update app_listeners set verified = coalesce((was->>'person')::smallint, 0) where id = p_account and verified = 5;
    update app_artists set verified = coalesce((was->'pages'->>(id::text))::smallint, 0) where account_id = p_account and verified = 5;
  end if;
  insert into studio_activity (action, entity, entity_id, detail, created_at)
    values (case when p_on then 'gave' else 'took back' end, 'company', p_account::text, left(coalesce(p_by, '') || ' → Company: ' || who.name, 300), to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'));
  return 'ok';
end $$;
revoke all on function public.app_set_company(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.app_set_company(bigint, boolean, text) to service_role;

insert into public.app_held_names (name, whose) select n, 'Rotana' from unnest(array['rotana', 'rotanamusic', 'rotanaofficial', 'rotanamusicofficial', 'officialrotana', 'rotanaaudio', 'rotanarecords', 'rotanaksa', 'rotanasa', 'rotanagroup', 'rotanamedia', 'rotanatv', 'rotanakhalijia', 'rotanaapp']) n on conflict do nothing;
