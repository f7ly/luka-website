-- 0002: Studio features
-- Safe and repeatable. Never drops or rewrites existing user data.

CREATE TABLE IF NOT EXISTS studio_library (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL CHECK (category IN ('audio', 'video', 'frequency')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  media_url TEXT NOT NULL DEFAULT '',
  external_url TEXT NOT NULL DEFAULT '',
  artwork_url TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_studio_library_category_order
  ON studio_library(category, sort_order ASC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_studio_library_published
  ON studio_library(category, published, sort_order ASC);

CREATE TABLE IF NOT EXISTS release_metadata (
  content_id INTEGER PRIMARY KEY,
  release_type TEXT NOT NULL DEFAULT 'single',
  release_date TEXT NOT NULL DEFAULT '',
  label_name TEXT NOT NULL DEFAULT '',
  upc TEXT NOT NULL DEFAULT '',
  isrc TEXT NOT NULL DEFAULT '',
  genre TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',
  explicit TEXT NOT NULL DEFAULT 'no',
  copyright_line TEXT NOT NULL DEFAULT '',
  producer TEXT NOT NULL DEFAULT '',
  songwriter TEXT NOT NULL DEFAULT '',
  duration TEXT NOT NULL DEFAULT '',
  spotify_url TEXT NOT NULL DEFAULT '',
  apple_music_url TEXT NOT NULL DEFAULT '',
  youtube_music_url TEXT NOT NULL DEFAULT '',
  soundcloud_url TEXT NOT NULL DEFAULT '',
  tidal_url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS studio_activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL DEFAULT '',
  entity_id TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_studio_activity_created
  ON studio_activity(created_at DESC);

CREATE TABLE IF NOT EXISTS youtube_oauth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  refresh_token TEXT NOT NULL,
  channel_id TEXT NOT NULL DEFAULT '',
  channel_title TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS youtube_oauth_states (
  state TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_youtube_oauth_states_expiry
  ON youtube_oauth_states(expires_at);
