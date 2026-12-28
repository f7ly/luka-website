-- Settings: hiding like counts, who can tag you (and asking you first), and what's picked in the app kept with the account.
alter table public.app_wave_settings
  add column if not exists hide_likes boolean not null default false,
  add column if not exists tags text not null default 'everyone',
  add column if not exists tag_approval boolean not null default false,
  add column if not exists app_prefs jsonb not null default '{}'::jsonb;
-- Being tagged went by the mentions setting until now: what was picked there stays.
update public.app_wave_settings set tags = mentions where mentions in ('followers', 'none') and tags = 'everyone';
-- People asked before their tag shows.
alter table public.app_waves add column if not exists people_asked bigint[];

-- Someone's answer to being tagged, in one step (two people answering at once don't undo each other).
create or replace function public.app_tag_say(p_wave bigint, p_me bigint, p_yes boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if p_yes then
    update public.app_waves set people = array_append(array_remove(coalesce(people, '{}'), p_me), p_me), people_asked = nullif(array_remove(people_asked, p_me), '{}')
      where id = p_wave and p_me = any(people_asked);
  else
    update public.app_waves set people = nullif(array_remove(people, p_me), '{}'), people_asked = nullif(array_remove(people_asked, p_me), '{}')
      where id = p_wave and (p_me = any(people) or p_me = any(people_asked));
  end if;
  get diagnostics n = row_count; return n > 0;
end $$;
revoke all on function public.app_tag_say(bigint, bigint, boolean) from public, anon, authenticated;
grant execute on function public.app_tag_say(bigint, bigint, boolean) to service_role;
