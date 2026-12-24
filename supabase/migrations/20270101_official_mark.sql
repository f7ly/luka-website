-- The app's own account (@LuKaWaves, 19) has a mark of its own: verified = 4. No other account can have it, and nothing that
-- gives or takes the other marks touches it.
create or replace function public.app_badge(p_verified integer, p_owner integer default 0) returns jsonb language sql immutable set search_path to 'public' as $function$
  select case coalesce(p_verified, 0) when 2 then '"pink"'::jsonb when 3 then '"black"'::jsonb when 4 then '"official"'::jsonb else to_jsonb(coalesce(p_verified, 0) = 1 or coalesce(p_owner, 0) = 1) end
$function$;
revoke all on function public.app_badge(integer, integer) from public, anon, authenticated;
grant execute on function public.app_badge(integer, integer) to service_role;

alter table public.app_listeners drop constraint if exists app_listeners_official, add constraint app_listeners_official check (verified <> 4 or id = 19);
alter table public.app_artists drop constraint if exists app_artists_official, add constraint app_artists_official check (verified <> 4);

-- Special Access turns a mark black: never the pink one, nor this one.
do $do$
declare d text;
begin
  d := replace(replace(pg_get_functiondef('public.app_set_special_access(bigint,boolean)'::regprocedure), 'who.verified <> 2', 'who.verified not in (2, 4)'),
    'where id = p_account and verified <> 2', 'where id = p_account and verified not in (2, 4)');
  if position('not in (2, 4)' in d) = 0 then raise exception 'not found'; end if;
  execute d;
end $do$;
