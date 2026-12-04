-- Shorts (upright YouTube videos) are not frequencies: they are kept out of the app.
-- Hidden (not deleted) and remembered, so the next channel check doesn't bring them back.
CREATE OR REPLACE FUNCTION public.app_hide_shorts() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.youtube_id IS NOT NULL AND NEW.youtube_id <> '' AND NEW.artwork_ratio IS NOT NULL AND NEW.artwork_ratio < 0.9 THEN
    NEW.published := 0;
    INSERT INTO public.app_skipped_videos (youtube_id, reason) VALUES (NEW.youtube_id, 'short') ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.app_hide_shorts() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS app_tracks_hide_shorts ON public.app_tracks;
CREATE TRIGGER app_tracks_hide_shorts BEFORE INSERT OR UPDATE OF artwork_ratio, published ON public.app_tracks
  FOR EACH ROW EXECUTE FUNCTION public.app_hide_shorts();

INSERT INTO public.app_skipped_videos (youtube_id, reason)
  SELECT youtube_id, 'short' FROM public.app_tracks WHERE youtube_id <> '' AND artwork_ratio < 0.9 ON CONFLICT DO NOTHING;
UPDATE public.app_tracks SET published = 0 WHERE youtube_id <> '' AND artwork_ratio < 0.9 AND published = 1;
