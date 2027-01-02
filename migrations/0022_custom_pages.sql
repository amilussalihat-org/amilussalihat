-- Migration 0022: Custom Rich-Text Pages CMS (Admin-authored rich HTML pages served at /p/:slug)
CREATE TABLE IF NOT EXISTS custom_pages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title_bn TEXT NOT NULL,
  title_en TEXT NOT NULL DEFAULT '',
  content_bn TEXT NOT NULL DEFAULT '',
  content_en TEXT NOT NULL DEFAULT '',
  meta_description_bn TEXT NOT NULL DEFAULT '',
  meta_description_en TEXT NOT NULL DEFAULT '',
  is_published INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
  show_in_header INTEGER NOT NULL DEFAULT 0 CHECK (show_in_header IN (0, 1)),
  show_in_footer INTEGER NOT NULL DEFAULT 1 CHECK (show_in_footer IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 50,
  author_member_id INTEGER DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_custom_pages_published_nav
  ON custom_pages(is_published, show_in_header, show_in_footer, sort_order ASC, id ASC);
