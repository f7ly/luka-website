-- Saves many cover shapes in one call.
CREATE OR REPLACE FUNCTION public.app_set_artwork_ratios(items jsonb)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
  WITH changed AS (
    UPDATE public.app_tracks t SET artwork_ratio = (i->>'ratio')::real
    FROM jsonb_array_elements(items) i
    WHERE t.youtube_id = i->>'youtube_id'
    RETURNING 1
  ) SELECT count(*)::integer FROM changed;
$$;
REVOKE ALL ON FUNCTION public.app_set_artwork_ratios(jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_set_artwork_ratios(jsonb) TO service_role;
