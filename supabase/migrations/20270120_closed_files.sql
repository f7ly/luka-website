-- The room for files that aren't for everyone (src/worker/closed-files.js): nobody opens it from outside, only the
-- server does. And no file bigger than 50 MB goes into either (heavy ones come in pieces).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
select 'luka-private', 'luka-private', false, 52428800, allowed_mime_types from storage.buckets where id = 'luka-media'
on conflict (id) do nothing;
update storage.buckets set file_size_limit = 52428800 where id = 'luka-media';

-- What's still in the open room and shouldn't be (moved there, never deleted).
create or replace function public.app_files_to_close(p_limit int) returns setof text language sql stable security definer set search_path to '' as $$
  select o.name from storage.objects o where o.bucket_id = 'luka-media' and o.name ~ '^(dm|waves|tickets)/'
  order by (o.name ~ '^dm/') desc, o.created_at desc limit least(greatest(p_limit, 1), 50);
$$;
revoke all on function public.app_files_to_close(int) from public, anon, authenticated;
grant execute on function public.app_files_to_close(int) to service_role;

-- The watch on new files looks in both rooms.
create or replace function public.app_new_files(p_after text, p_limit int)
returns table (name text, at text) language sql stable security definer set search_path to '' as $$
  select o.name, coalesce(o.updated_at, o.created_at)::text
  from storage.objects o
  where o.bucket_id in ('luka-media', 'luka-private') and o.name !~ '^(covers|diagnostics|audio/yt-)' and o.name !~ '\.part[1-9]\d*$'
    and (p_after is null or coalesce(o.updated_at, o.created_at) > p_after::timestamptz)
  order by coalesce(o.updated_at, o.created_at), o.name limit least(greatest(p_limit, 1), 50);
$$;
revoke all on function public.app_new_files(text, int) from public, anon, authenticated;
grant execute on function public.app_new_files(text, int) to service_role;
