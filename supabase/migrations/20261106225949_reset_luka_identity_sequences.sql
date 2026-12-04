create or replace function public.reset_luka_identity_sequences()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  sequence_name text;
  table_name text;
  max_id bigint;
begin
  foreach table_name in array array['content', 'tickets', 'studio_library', 'studio_activity'] loop
    sequence_name := pg_get_serial_sequence(format('public.%I', table_name), 'id');
    if sequence_name is not null then
      execute format('select coalesce(max(id), 0) from public.%I', table_name) into max_id;
      if max_id = 0 then
        perform setval(sequence_name, 1, false);
      else
        perform setval(sequence_name, max_id, true);
      end if;
    end if;
  end loop;
end;
$$;

revoke all on function public.reset_luka_identity_sequences() from public, anon, authenticated;
grant execute on function public.reset_luka_identity_sequences() to service_role;
