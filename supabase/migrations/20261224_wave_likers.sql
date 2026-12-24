-- Who liked a wave, for its maker: the newest first, a page at a time, with who's here now.
create index if not exists app_wave_likes_wave_new on public.app_wave_likes (wave_id, created_at desc);
create or replace function public.app_wave_likers(p_wave bigint, p_me bigint, p_skip integer default 0, p_limit integer default 40) returns jsonb language sql stable set search_path to 'public' as $$
  with seen as (select l.account_id, l.created_at from app_wave_likes l where l.wave_id = p_wave
      and not exists (select 1 from app_message_blocks b where (b.blocker_id = p_me and b.blocked_id = l.account_id) or (b.blocker_id = l.account_id and b.blocked_id = p_me))
      and not exists (select 1 from app_paused p where p.account_id = l.account_id and l.account_id <> p_me)),
  page as (select * from seen order by created_at desc, account_id offset greatest(0, p_skip) limit least(greatest(1, p_limit), 100)),
  shows as (select coalesce((select s.show_active from app_wave_settings s where s.account_id = p_me), true) mine)
  select jsonb_build_object('total', (select count(*) from seen), 'items', coalesce((select jsonb_agg(app_wave_face(page.account_id) || jsonb_build_object('at', created_at, 'me', account_id = p_me,
      'following', exists (select 1 from app_followed_ids(p_me) f where f.id = page.account_id),
      'here', account_id = p_me or ((select mine from shows) and coalesce((select s.show_active from app_wave_settings s where s.account_id = page.account_id), true)
        and not exists (select 1 from app_restricts r where (r.account_id = page.account_id and r.other_id = p_me) or (r.account_id = p_me and r.other_id = page.account_id))
        and exists (select 1 from app_presence h where h.account_id = page.account_id and h.seen_at > now() - interval '100 seconds'))) order by created_at desc, account_id) from page), '[]'))
$$;
revoke all on function public.app_wave_likers(bigint, bigint, integer, integer) from public, anon, authenticated;
grant execute on function public.app_wave_likers(bigint, bigint, integer, integer) to service_role;
