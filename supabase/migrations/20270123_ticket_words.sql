-- A ticket's replies are added to it, never written over: two sent together both stay.
create or replace function app_ticket_say(p_id bigint, p_say jsonb) returns void language sql set search_path to 'public' as $$
  update tickets set user_replies = (case when user_replies is json array then user_replies::jsonb else '[]'::jsonb end || jsonb_build_array(p_say))::text where id = p_id;
$$;
revoke all on function app_ticket_say(bigint, jsonb) from public, anon, authenticated;
grant execute on function app_ticket_say(bigint, jsonb) to service_role;
