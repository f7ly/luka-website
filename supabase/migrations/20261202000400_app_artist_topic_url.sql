-- The artist's YouTube Music / Topic links, kept apart from the main channel.
ALTER TABLE public.app_artists ADD COLUMN IF NOT EXISTS topic_url text NOT NULL DEFAULT '';
