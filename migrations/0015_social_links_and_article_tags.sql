-- Migration 0015: Site settings (editable footer social links) + Article tags & reusable categories/tags
ALTER TABLE articles ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS site_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS article_taxonomies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('category', 'tag')),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (kind, name)
);

CREATE INDEX IF NOT EXISTS idx_article_taxonomies_kind ON article_taxonomies(kind, name);

INSERT OR IGNORE INTO article_taxonomies (kind, name)
SELECT DISTINCT 'category', TRIM(category)
FROM articles
WHERE TRIM(category) <> '';

INSERT OR IGNORE INTO site_settings (setting_key, setting_value)
VALUES (
  'social_links',
  '{"facebook_url":"https://www.facebook.com","youtube_url":"https://www.youtube.com","whatsapp_url":"https://wa.me","telegram_url":"https://t.me","email":"mailto:contact@amilussalihat.org"}'
);
