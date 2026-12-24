-- The labels under a profile's name. Special Access is kept by itself, given and taken in LuKa Studio only.
create table if not exists public.app_special_access (
  account_id bigint primary key references public.app_listeners(id) on delete cascade,
  marks jsonb not null default '{}'::jsonb, -- the verified marks as they were before
  given_at timestamptz not null default now()
);
alter table public.app_special_access enable row level security;
revoke all on public.app_special_access from public, anon, authenticated;
grant select, insert, update, delete on public.app_special_access to service_role;
-- The app owner's own account: both labels, and its mark is never changed.
alter table public.app_listeners add column if not exists owner_account boolean not null default false;

create or replace function public.app_set_special_access(p_account bigint, p_on boolean) returns boolean
language plpgsql set search_path = public as $$
declare was jsonb; who app_listeners%rowtype;
begin
  select * into who from app_listeners where id = p_account for update;
  if not found then return null; end if;
  if p_on then
    insert into app_special_access (account_id) values (p_account) on conflict do nothing;
    if not found then return true; end if;
    if not who.owner_account then
      select jsonb_build_object('pages', coalesce(jsonb_object_agg(id::text, verified), '{}'::jsonb)) into was
        from app_artists where account_id = p_account and owner = 0 and verified <> 2;
      if who.verified <> 2 then was := was || jsonb_build_object('person', who.verified); end if;
      update app_special_access set marks = was where account_id = p_account;
      update app_listeners set verified = 3 where id = p_account and verified <> 2;
      update app_artists set verified = 3 where account_id = p_account and owner = 0 and verified <> 2;
    end if;
  else
    delete from app_special_access where account_id = p_account returning marks into was;
    if not found then return false; end if;
    update app_listeners set verified = coalesce((was->>'person')::smallint, 0) where id = p_account and verified = 3;
    update app_artists set verified = coalesce((was->'pages'->>(id::text))::smallint, 0) where account_id = p_account and verified = 3;
  end if;
  insert into studio_activity (action, entity, entity_id, detail, created_at)
    values (case when p_on then 'gave' else 'took back' end, 'special access', p_account::text, 'Special Access: ' || left(who.name, 200), to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'));
  return p_on;
end $$;
revoke execute on function public.app_set_special_access(bigint, boolean) from public, anon, authenticated;
grant execute on function public.app_set_special_access(bigint, boolean) to service_role;
