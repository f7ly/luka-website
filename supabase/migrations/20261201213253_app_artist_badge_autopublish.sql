-- Verified badge for artists, and whether new channel videos go live on their own.
ALTER TABLE public.app_artists ADD COLUMN IF NOT EXISTS verified smallint NOT NULL DEFAULT 0;
ALTER TABLE public.app_artists ADD COLUMN IF NOT EXISTS auto_publish smallint NOT NULL DEFAULT 1;
