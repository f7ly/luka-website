-- Store only daily country aggregates; never store visitor IP addresses or identities.
CREATE TABLE IF NOT EXISTS public.site_places (
  visit_date text NOT NULL,
  country_code text NOT NULL,
  visits bigint NOT NULL DEFAULT 0 CHECK (visits >= 0),
  PRIMARY KEY (visit_date, country_code)
);

CREATE INDEX IF NOT EXISTS idx_site_places_country_date
  ON public.site_places (country_code, visit_date);
CREATE INDEX IF NOT EXISTS idx_site_places_date
  ON public.site_places (visit_date);

ALTER TABLE public.site_places ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.site_places FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.site_places TO service_role;

CREATE OR REPLACE FUNCTION public.increment_site_place(p_visit_date text, p_country_code text)
RETURNS void
LANGUAGE plpgsql
SET search_path TO public
AS $function$
BEGIN
  IF p_visit_date IS NULL OR p_visit_date !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid visit date';
  END IF;
  IF p_country_code IS NULL OR p_country_code !~ '^[A-Z]{2}$' THEN
    RETURN;
  END IF;

  INSERT INTO public.site_places (visit_date, country_code, visits)
  VALUES (p_visit_date, p_country_code, 1)
  ON CONFLICT (visit_date, country_code)
  DO UPDATE SET visits = public.site_places.visits + 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.increment_site_visit(p_visit_date text)
RETURNS void
LANGUAGE sql
SET search_path TO pg_catalog, public
AS $function$
  INSERT INTO public.site_visits (visit_date, visits)
  VALUES (p_visit_date, 1)
  ON CONFLICT (visit_date)
  DO UPDATE SET visits = public.site_visits.visits + 1;
$function$;

REVOKE ALL ON FUNCTION public.increment_site_place(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.increment_site_visit(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_site_place(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_site_visit(text) TO service_role;
