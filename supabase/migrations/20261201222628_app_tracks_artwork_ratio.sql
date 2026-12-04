-- The real width / height of each YouTube video, so its cover keeps the original shape.
ALTER TABLE public.app_tracks ADD COLUMN IF NOT EXISTS artwork_ratio real;
