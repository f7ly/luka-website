-- A verified mark can have a colour of its own: verified = 2 is the pink one.
create or replace function public.app_badge(p_verified integer, p_owner integer default 0) returns jsonb language sql immutable set search_path to 'public' as $$
  select case when coalesce(p_verified, 0) = 2 then '"pink"'::jsonb else to_jsonb(coalesce(p_verified, 0) = 1 or coalesce(p_owner, 0) = 1) end
$$;
revoke all on function public.app_badge(integer, integer) from public, anon, authenticated;
grant execute on function public.app_badge(integer, integer) to service_role;
do $$ declare f regprocedure; d text; begin
  foreach f in array array['public.app_wave_face(bigint)'::regprocedure, 'public.app_follow_list(bigint,bigint,text,text,integer,integer)'::regprocedure] loop
    d := replace(pg_get_functiondef(f), 'case when a.id is null then coalesce(l.verified, 0) = 1 else coalesce(a.verified, 0) = 1 or coalesce(a.owner, 0) = 1 end', 'case when a.id is null then app_badge(l.verified::int) else app_badge(a.verified::int, a.owner::int) end');
    if position('app_badge' in d) = 0 then raise exception 'not found in %', f; end if;
    execute d;
  end loop;
end $$;
update public.app_listeners set verified = 2 where id = 17 and username = 'G';
