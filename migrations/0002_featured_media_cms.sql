-- LuKa CMS defaults for the featured media / Section 01 controls.
-- Safe to run on an existing D1 database: INSERT OR IGNORE preserves saved values.
-- The content table already stores title, description, audio/video URL,
-- external YouTube/Spotify URL, artwork URL, publish state and ordering.

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('music_section_title', 'Latest Release'),
  ('music_title', 'Experience the newest frequencies'),
  ('music_desc', 'Every track is a different place. Step inside the sound and discover the world of LuKa.'),
  ('music_enabled', '1'),
  ('featured_content_id', ''),
  ('track_label', 'Featured Release'),
  ('music_link_text', 'Listen on streaming platforms ↗'),
  ('music_link_url', '#streaming');
