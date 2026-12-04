-- Also saves the sharpest YouTube cover, but never over a cover set by hand.
CREATE OR REPLACE FUNCTION public.app_set_artwork_ratios(items jsonb)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
  WITH changed AS (
    UPDATE public.app_tracks t SET
      artwork_ratio = (i->>'ratio')::real,
      artwork_url = CASE WHEN coalesce(i->>'art', '') <> '' AND (t.artwork_url = '' OR t.artwork_url LIKE 'https://i.ytimg.com/%') THEN i->>'art' ELSE t.artwork_url END
    FROM jsonb_array_elements(items) i
    WHERE t.youtube_id = i->>'youtube_id'
    RETURNING 1
  ) SELECT count(*)::integer FROM changed;
$$;
