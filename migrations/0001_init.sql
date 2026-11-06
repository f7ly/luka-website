-- Safe initial D1 migration for Luka website.
-- Idempotent: preserves existing rows and never drops tables.

CREATE TABLE IF NOT EXISTS content (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK(kind IN ('release','visual')),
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
('artist_bio','Independent artist building a world through sound, visuals and personal expression.');

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','closed')),
  admin_reply TEXT DEFAULT '',
  admin_reply_at DATETIME DEFAULT NULL,
  user_replies TEXT DEFAULT '[]',
  image_url TEXT DEFAULT '',
  admin_image_url TEXT DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_created ON tickets(created_at DESC);

CREATE TABLE IF NOT EXISTS site_visits (
  visit_date TEXT PRIMARY KEY,
  visits INTEGER NOT NULL DEFAULT 0
);
