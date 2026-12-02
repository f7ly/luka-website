-- A listener's profile picture, and which tracks came from release lists (YouTube Music / Topic).
ALTER TABLE public.app_listeners ADD COLUMN IF NOT EXISTS avatar_url text NOT NULL DEFAULT '';
ALTER TABLE public.app_tracks ADD COLUMN IF NOT EXISTS from_release smallint NOT NULL DEFAULT 0;
