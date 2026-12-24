-- Files that came or changed since the last look, oldest first (the server reads their first bytes, see file-check.js).
create or replace function public.app_new_files(p_after text, p_limit int)
returns table (name text, at text) language sql stable security definer set search_path to '' as $$
  select o.name, coalesce(o.updated_at, o.created_at)::text
  from storage.objects o
  where o.bucket_id = 'luka-media' and o.name !~ '^(covers|diagnostics|audio/yt-)' and o.name !~ '\.part[1-9]\d*$'
    and (p_after is null or coalesce(o.updated_at, o.created_at) > p_after::timestamptz)
  order by coalesce(o.updated_at, o.created_at), o.name limit least(greatest(p_limit, 1), 50);
$$;
revoke all on function public.app_new_files(text, int) from public, anon, authenticated;
grant execute on function public.app_new_files(text, int) to service_role;
