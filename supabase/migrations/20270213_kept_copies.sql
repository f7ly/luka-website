-- A copy of the rows, put aside every six hours (see src/worker/keep.js). For the server only.
-- What to take, in what order. Left out: keys and codes, and the songs' marks (they are made again from the songs).
create or replace function public.app_keep_plan() returns table(name text, rows bigint, sorted text)
 language plpgsql stable security definer set search_path to 'public' as $$
declare r record;
begin
  for r in select c.oid, c.relname::text t, (select string_agg(quote_ident(a.attname), ',' order by k.ord) from pg_constraint p, unnest(p.conkey) with ordinality k(n, ord)
      join pg_attribute a on a.attnum = k.n where p.conrelid = c.oid and p.contype = 'p' and a.attrelid = c.oid) pk
    from pg_class c where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace and c.relname not in ('app_private', 'admin_sessions', 'app_phone_codes', 'app_login_tickets', 'app_signups',
      'app_email_changes', 'app_sign_in_tries', 'youtube_oauth', 'youtube_oauth_states', 'app_track_vectors', 'app_track_prints') order by c.relname loop
    name := r.t; sorted := coalesce(r.pk, '1'); execute format('select count(*) from public.%I', r.t) into rows; return next;
  end loop;
end $$;
-- Those tables' rows, all seen at the same moment: { table: [rows] }. Each asked for as [table, from, how many].
create or replace function public.app_keep_rows(p_pages jsonb) returns jsonb
 language plpgsql stable security definer set search_path to 'public' as $$
declare p jsonb; o text; got jsonb; said jsonb := '{}'; plan jsonb;
begin
  select jsonb_object_agg(k.name, k.sorted) into plan from app_keep_plan() k;
  for p in select * from jsonb_array_elements(p_pages) loop
    o := plan->>(p->>0); if o is null then raise exception 'not kept'; end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from (select * from public.%I order by %s limit %s offset %s) t', p->>0, o, (p->>2)::int, (p->>1)::int) into got;
    said := said || jsonb_build_object(p->>0, got);
  end loop;
  return said;
end $$;
revoke all on function public.app_keep_plan(), public.app_keep_rows(jsonb) from public, anon, authenticated;
grant execute on function public.app_keep_plan(), public.app_keep_rows(jsonb) to service_role;
-- The look at new files passes over the copies.
create or replace function public.app_new_files(p_after text, p_limit integer) returns table(name text, at text)
 language sql stable security definer set search_path to '' as $$
  with fresh as materialized (
    select o.name, o.bucket_id, coalesce(o.updated_at, o.created_at) as at from storage.objects o
    where p_after is null or coalesce(o.updated_at, o.created_at) > p_after::timestamptz)
  select f.name, f.at::text from fresh f
  where f.bucket_id in ('luka-media', 'luka-private') and f.name !~ '^(covers|diagnostics|kept|audio/yt-)' and f.name !~ '\.part[1-9]\d*$'
  order by f.at, f.name limit least(greatest(p_limit, 1), 50);
$$;
