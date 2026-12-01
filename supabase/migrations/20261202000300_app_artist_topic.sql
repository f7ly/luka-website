-- Whether the artist's "- Topic" channel has been looked for already.
ALTER TABLE public.app_artists ADD COLUMN IF NOT EXISTS topic_checked smallint NOT NULL DEFAULT 0;
