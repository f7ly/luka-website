-- 0003: Ambient sound defaults and core query indexes
-- Safe to apply to an existing D1 database. Existing settings are preserved.

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('background_audio_url', ''),
  ('background_audio_enabled', '0'),
  ('background_audio_volume', '8'),
  ('background_audio_echo', '12');

CREATE INDEX IF NOT EXISTS idx_content_public_order
  ON content(published, sort_order ASC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_content_kind_order
  ON content(kind, sort_order ASC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_site_visits_date
  ON site_visits(visit_date);
