-- A wave that fewer people may see from now on (only me, friends, deleted, a private account): its files get new addresses,
-- so links to the old ones stop working (src/worker/close-files.js, every 5 minutes).
alter table public.app_waves add column if not exists hide_files boolean not null default false, add column if not exists old_files text[], add column if not exists files_moved_at timestamptz;
create index if not exists app_waves_hide_files on public.app_waves (id) where hide_files;
create index if not exists app_waves_old_files on public.app_waves (files_moved_at) where old_files is not null;
create or replace function public.app_wave_closed(p_status text, p_visibility text) returns int language sql immutable set search_path to 'public' as $$
  select case when p_status in ('removed', 'blocked') then 4 when p_status = 'hidden' or p_visibility = 'me' then 3 when p_visibility = 'friends' then 2 when p_visibility = 'followers' then 1 else 0 end;
$$;
create or replace function public.app_wave_closing() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if app_wave_closed(new.status, new.visibility) > app_wave_closed(old.status, old.visibility) then new.hide_files := true; end if;
  return new;
end $$;
create or replace trigger app_wave_closing before update of status, visibility on public.app_waves for each row execute function app_wave_closing();
create or replace function public.app_account_closing() returns trigger language plpgsql set search_path to 'public' as $$
begin
  update app_waves set hide_files = true where account_id = new.account_id and status = 'live';
  return null;
end $$;
create or replace trigger app_account_closing after update of private on public.app_wave_settings for each row when (new.private and not coalesce(old.private, false)) execute function app_account_closing();
revoke all on function public.app_wave_closed(text, text), public.app_wave_closing(), public.app_account_closing() from public, anon, authenticated;
grant execute on function public.app_wave_closed(text, text), public.app_wave_closing(), public.app_account_closing() to service_role;
