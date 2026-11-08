-- Restrict application tables to the Worker service role.
-- RLS remains enabled; public browser roles receive no table or sequence privileges.
DO $$
DECLARE
  table_name text;
  protected_tables text[] := ARRAY[
    'admin_sessions',
    'content',
    'release_metadata',
    'settings',
    'site_visits',
    'studio_activity',
    'studio_library',
    'tickets',
    'youtube_oauth',
    'youtube_oauth_states'
  ];
BEGIN
  FOREACH table_name IN ARRAY protected_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', table_name);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', table_name);

    IF NOT EXISTS (
      SELECT 1
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = table_name
        AND policyname = 'service_role_only'
    ) THEN
      EXECUTE format(
        'CREATE POLICY service_role_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
        table_name
      );
    END IF;
  END LOOP;
END
$$;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
