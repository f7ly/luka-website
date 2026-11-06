-- LuKa D1 schema snapshot (SAFE / NON-DESTRUCTIVE)
-- Mirrors the runtime Worker schema. Existing rows and tables are preserved.
-- This file intentionally contains no DROP, DELETE, or table-replacement statements.
-- Safe to execute repeatedly; existing rows are preserved.

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_token_hash ON admin_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expiry ON admin_sessions(expires_at);

CREATE TABLE IF NOT EXISTS content (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT 'release' CHECK(kind IN ('release','visual')),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  file_url TEXT DEFAULT '',
  external_url TEXT DEFAULT '',
  artwork_url TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sort_order INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

INSERT OR IGNORE INTO settings (key,value) VALUES
('youtube','https://youtube.com/@notlwka'),
('instagram','https://instagram.com/lw.x'),
('x','https://x.com/NotLwka'),
('apple_music','https://music.apple.com/'),
('spotify',''),
('artist_name','LuKa'),
('artist_bio','Independent artist building a world through sound, visuals and personal expression.'),
('background_audio_url',''),
('background_audio_enabled','0'),
('background_audio_volume','8'),
('background_audio_echo','12');

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT 'inquiry',
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','closed')),
  admin_reply TEXT DEFAULT '',
  admin_reply_at DATETIME DEFAULT NULL,
  user_replies TEXT DEFAULT '[]',
  image_url TEXT DEFAULT '',
  admin_image_url TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_created ON tickets(created_at DESC);

CREATE TABLE IF NOT EXISTS site_visits (
  visit_date TEXT PRIMARY KEY,
  visits INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS studio_library (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL CHECK(category IN ('audio','video','frequency')),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  media_url TEXT DEFAULT '',
  external_url TEXT DEFAULT '',
  artwork_url TEXT DEFAULT '',
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_studio_library_category_order ON studio_library(category,sort_order ASC,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_studio_library_published ON studio_library(category,published,sort_order ASC);

CREATE TABLE IF NOT EXISTS release_metadata (
  content_id INTEGER PRIMARY KEY,
  release_type TEXT NOT NULL DEFAULT 'single',
  release_date TEXT DEFAULT '',
  label_name TEXT DEFAULT '',
  upc TEXT DEFAULT '',
  isrc TEXT DEFAULT '',
  genre TEXT DEFAULT '',
  language TEXT DEFAULT '',
  explicit TEXT DEFAULT 'no',
  copyright_line TEXT DEFAULT '',
  producer TEXT DEFAULT '',
  songwriter TEXT DEFAULT '',
  duration TEXT DEFAULT '',
  spotify_url TEXT DEFAULT '',
  apple_music_url TEXT DEFAULT '',
  youtube_music_url TEXT DEFAULT '',
  soundcloud_url TEXT DEFAULT '',
  tidal_url TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS studio_activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL DEFAULT '',
  entity_id TEXT DEFAULT '',
  detail TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_studio_activity_created ON studio_activity(created_at DESC);

CREATE TABLE IF NOT EXISTS youtube_oauth (
  id INTEGER PRIMARY KEY CHECK(id=1),
  refresh_token TEXT NOT NULL,
  channel_id TEXT DEFAULT '',
  channel_title TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS youtube_oauth_states (
  state TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_youtube_oauth_states_expiry ON youtube_oauth_states(expires_at);

CREATE INDEX IF NOT EXISTS idx_content_public_order ON content(published,sort_order ASC,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_content_kind_order ON content(kind,sort_order ASC,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_site_visits_date ON site_visits(visit_date);
