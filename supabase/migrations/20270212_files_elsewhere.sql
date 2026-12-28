-- The files and the rest may be kept beside two databases (see src/worker/db-home.js). Beside the files: what is there.
-- Beside the rest: what nothing uses any more, and what has gone. For the server only.
create or replace function public.app_files_inside(p_paths text[]) returns setof text
 language sql stable security definer set search_path to '' as $$
  select distinct o.name from storage.objects o, unnest(p_paths[1:200]) d(p)
  where o.bucket_id in ('luka-media', 'luka-private') and (o.name = d.p or o.name like replace(d.p, '_', '\_') || '.part%');
$$;
create or replace function public.app_files_of(p_id bigint) returns setof text
 language sql stable security definer set search_path to '' as $$
  select o.name from storage.objects o where o.bucket_id in ('luka-media', 'luka-private')
    and (o.name like 'waves/' || p_id || '/%' or o.name like 'dm/' || p_id || '/%' or o.name like 'listeners/' || p_id || '-%');
$$;
create or replace function public.app_files_due(p_limit integer) returns setof text
 language plpgsql security definer set search_path to 'public' as $$
declare due text[];
begin
  select array_agg(path) into due from (select path from app_files_left
    where at < now() - case when path ~ '^(dm|waves|tickets|closed)/' then interval '1 hour' else interval '1 day' end
    order by at limit least(greatest(p_limit, 1), 100)) d;
  if due is null then return; end if;
  delete from app_files_left where path in (select app_files_used(due));
  return query select path from app_files_left where path = any(due);
end $$;
create or replace function public.app_files_gone(p_paths text[], p_inside text[]) returns void
 language sql security definer set search_path to 'public' as $$
  delete from app_files_left l where l.path = any(p_paths) and not exists (select 1 from unnest(coalesce(p_inside, '{}')) i where i = l.path or starts_with(i, l.path || '.part'));
$$;
revoke all on function public.app_files_inside(text[]), public.app_files_of(bigint), public.app_files_due(integer), public.app_files_gone(text[], text[]) from public, anon, authenticated;
grant execute on function public.app_files_inside(text[]), public.app_files_of(bigint), public.app_files_due(integer), public.app_files_gone(text[], text[]) to service_role;
