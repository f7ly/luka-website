DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'admin_sessions','content','settings','tickets','site_visits',
    'studio_library','release_metadata','studio_activity','youtube_oauth','youtube_oauth_states'
  ] LOOP
    EXECUTE format('CREATE POLICY service_role_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
