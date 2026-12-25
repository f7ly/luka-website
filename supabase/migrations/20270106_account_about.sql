-- "About this account": where it was made (the country only, once), since when it's verified, and how many times its
-- username changed. Kept from today on; nothing is made up for what came before.
alter table public.app_listeners add column if not exists country text, add column if not exists verified_at timestamptz,
  add column if not exists handle_changes integer not null default 0, add column if not exists handle_at timestamptz;
alter table public.app_artists add column if not exists verified_at timestamptz,
  add column if not exists handle_changes integer not null default 0, add column if not exists handle_at timestamptz;
alter table public.app_listeners drop constraint if exists app_listeners_country_two, add constraint app_listeners_country_two check (country is null or country ~ '^[A-Z]{2}$');
update public.app_listeners set country = 'SA' where id = 19 and country is null;

create or replace function public.app_account_kept() returns trigger language plpgsql set search_path = '' as $$
declare was text; now_is text;
begin
  if tg_op = 'INSERT' then
    if coalesce(new.verified, 0) > 0 then new.verified_at := now(); end if;
    return new;
  end if;
  if coalesce(new.verified, 0) = 0 then new.verified_at := null;
  elsif coalesce(old.verified, 0) = 0 then new.verified_at := now();
  else new.verified_at := old.verified_at; end if;
  if tg_table_name = 'app_listeners' then
    new.country := old.country; -- where it was made never changes
    was := old.username; now_is := new.username;
  else -- the name shown is the one for Waves, when it has its own
    was := coalesce(nullif(to_jsonb(old) ->> 'wave_username', ''), old.username); now_is := coalesce(nullif(to_jsonb(new) ->> 'wave_username', ''), new.username);
  end if;
  if coalesce(was, '') <> '' and coalesce(now_is, '') <> '' and lower(was) <> lower(now_is) then
    new.handle_changes := old.handle_changes + 1; new.handle_at := now();
  end if;
  return new;
end $$;
revoke all on function public.app_account_kept() from public, anon, authenticated;
drop trigger if exists app_account_kept on public.app_listeners;
create trigger app_account_kept before insert or update of verified, username, country on public.app_listeners for each row execute function public.app_account_kept();
drop trigger if exists app_account_kept on public.app_artists;
create trigger app_account_kept before insert or update of verified, username, wave_username on public.app_artists for each row execute function public.app_account_kept();
