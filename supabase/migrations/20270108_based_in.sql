-- "Account based in": the country an account is used from now (the country only), so it moves with it.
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
    -- Never forgotten once known; the app's own account stays in Saudi Arabia.
    new.country := case when new.id = 19 then 'SA' else coalesce(new.country, old.country) end;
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
