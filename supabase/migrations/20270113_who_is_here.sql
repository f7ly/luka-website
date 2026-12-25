-- Who is in the app now, of the people whose being here you may see: they've written to you, both of you have Activity status
-- on, and nobody limited, blocked or paused anything. Asked once a minute by the app; only the server may call it.
create or replace function public.app_who_is_here(p_me bigint) returns jsonb
language sql stable set search_path = '' as $$
  select case when p_me <= 0 or not coalesce((select s.show_active from public.app_wave_settings s where s.account_id = p_me), true) then '[]'::jsonb else coalesce((
    select jsonb_agg(p.account_id) from (select account_id from public.app_presence where seen_at > now() - interval '100 seconds' and account_id <> p_me order by seen_at desc limit 2000) p
    where coalesce((select s.show_active from public.app_wave_settings s where s.account_id = p.account_id), true)
      and exists (select 1 from public.app_messages m where m.from_id = p.account_id and m.to_id = p_me)
      and not exists (select 1 from public.app_restricts r where r.account_id = p.account_id and r.other_id = p_me)
      and not exists (select 1 from public.app_message_blocks b where (b.blocker_id = p.account_id and b.blocked_id = p_me) or (b.blocker_id = p_me and b.blocked_id = p.account_id))
      and not exists (select 1 from public.app_paused x where x.account_id = p.account_id)), '[]'::jsonb) end
$$;
revoke all on function public.app_who_is_here(bigint) from public, anon, authenticated;
grant execute on function public.app_who_is_here(bigint) to service_role;
notify pgrst, 'reload schema';
