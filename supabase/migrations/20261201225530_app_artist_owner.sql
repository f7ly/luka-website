-- The app owner's artist page shows a black "Owner" mark instead of the blue one.
ALTER TABLE public.app_artists ADD COLUMN IF NOT EXISTS owner smallint NOT NULL DEFAULT 0;
