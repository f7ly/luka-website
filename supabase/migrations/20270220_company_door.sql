-- A kept username opens by itself for who it belongs to: signing up with it, on an email of their own domain that the code
-- sent there has proven. The account is a company's from its first moment, and every spelling kept for them becomes theirs.
alter table public.app_held_names add column if not exists door text check (door ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$');

create or replace function public.app_open_door(p_account bigint) returns text
language plpgsql set search_path = public as $$
declare who app_listeners%rowtype; held app_held_names%rowtype; said text;
begin
  select * into who from app_listeners where id = p_account for update;
  if not found then return 'gone'; end if;
  select * into held from app_held_names where name = lower(who.username) and door is not null for update;
  if not found or (held.account_id is not null and held.account_id <> p_account) or lower(split_part(who.email, '@', 2)) <> held.door or who.email like '%@%@%' then return 'no'; end if;
  said := app_set_company(p_account, true, 'Sign-up on @' || held.door);
  if said not in ('ok', 'same') then return said; end if;
  update app_held_names set account_id = p_account where whose = held.whose and account_id is null;
  return 'ok';
end $$;
revoke all on function public.app_open_door(bigint) from public, anon, authenticated;
grant execute on function public.app_open_door(bigint) to service_role;

update public.app_held_names set door = 'rotana.net' where name = 'rotana';
