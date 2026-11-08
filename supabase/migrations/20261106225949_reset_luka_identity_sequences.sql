-- Keep imported identity sequences aligned with the highest existing IDs.
CREATE OR REPLACE FUNCTION public.reset_luka_identity_sequences()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, public
AS $function$
DECLARE
  sequence_name text;
  table_name text;
  max_id bigint;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['content', 'tickets', 'studio_library', 'studio_activity'] LOOP
    sequence_name := pg_get_serial_sequence(format('public.%I', table_name), 'id');
    IF sequence_name IS NOT NULL THEN
      EXECUTE format('SELECT COALESCE(MAX(id), 0) FROM public.%I', table_name)
        INTO max_id;
      IF max_id = 0 THEN
        PERFORM setval(sequence_name, 1, false);
      ELSE
        PERFORM setval(sequence_name, max_id, true);
      END IF;
    END IF;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION public.reset_luka_identity_sequences() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_luka_identity_sequences() TO service_role;
SELECT public.reset_luka_identity_sequences();
