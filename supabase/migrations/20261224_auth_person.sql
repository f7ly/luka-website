-- Whether an email is already known to Supabase Auth, and ready for a code: an email that isn't gets a link instead.
create or replace function public.app_auth_person(p_email text) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', u.id, 'ready', u.email_confirmed_at is not null) from auth.users u where lower(u.email) = lower(p_email) and u.is_sso_user = false order by u.created_at limit 1
$$;
revoke all on function public.app_auth_person(text) from public, anon, authenticated;
grant execute on function public.app_auth_person(text) to service_role;
