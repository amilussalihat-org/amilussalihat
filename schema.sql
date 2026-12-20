-- Amilus Salihat (আমিলুস সালিহাত) — Cloudflare D1 (SQLite) Schema
-- Compatible with `wrangler d1 execute` and `migrations/0001_initial.sql`

PRAGMA foreign_keys = ON;

-- 1. Surahs (Chapters 1..114)
CREATE TABLE IF NOT EXISTS surahs (
  id INTEGER PRIMARY KEY,
  surah_number INTEGER NOT NULL UNIQUE,
  name_arabic TEXT NOT NULL,
  name_simple TEXT NOT NULL,
  name_english TEXT NOT NULL,
  name_bengali TEXT NOT NULL,
  revelation_place TEXT NOT NULL CHECK (revelation_place IN ('makkah', 'madinah')),
  revelation_order INTEGER NOT NULL DEFAULT 1,
  bismillah_pre INTEGER NOT NULL DEFAULT 1,
  ayah_count INTEGER NOT NULL,
  summary_bn TEXT NOT NULL DEFAULT '',
  summary_en TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_surahs_number ON surahs(surah_number);
CREATE INDEX IF NOT EXISTS idx_surahs_updated ON surahs(updated_at DESC, surah_number ASC);

-- 2. Ayahs (Verses with Arabic, Transliteration, Bengali & English translations)
CREATE TABLE IF NOT EXISTS ayahs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  surah_number INTEGER NOT NULL,
  ayah_number INTEGER NOT NULL,
  verse_key TEXT NOT NULL UNIQUE,
  juz_number INTEGER NOT NULL DEFAULT 1,
  page_number INTEGER NOT NULL DEFAULT 1,
  arabic_text TEXT NOT NULL,
  transliteration TEXT NOT NULL DEFAULT '',
  transliteration_bn TEXT NOT NULL DEFAULT '',
  translation_bn TEXT NOT NULL DEFAULT '',
  translation_en TEXT NOT NULL DEFAULT '',
  tafsir_note_bn TEXT NOT NULL DEFAULT '',
  tafsir_note_en TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (surah_number) REFERENCES surahs(surah_number) ON DELETE CASCADE,
  UNIQUE (surah_number, ayah_number)
);

CREATE INDEX IF NOT EXISTS idx_ayahs_surah_ayah ON ayahs(surah_number, ayah_number);
CREATE INDEX IF NOT EXISTS idx_ayahs_verse_key ON ayahs(verse_key);
CREATE INDEX IF NOT EXISTS idx_ayahs_updated ON ayahs(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ayahs_surah_updated ON ayahs(surah_number, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ayahs_tafsir_nonempty
  ON ayahs(updated_at DESC)
  WHERE TRIM(COALESCE(tafsir_note_bn, '')) <> '' OR TRIM(COALESCE(tafsir_note_en, '')) <> '';
CREATE INDEX IF NOT EXISTS idx_ayahs_surah_tafsir_nonempty
  ON ayahs(surah_number, ayah_number ASC)
  WHERE TRIM(COALESCE(tafsir_note_bn, '')) <> '' OR TRIM(COALESCE(tafsir_note_en, '')) <> '';

-- 3. Word-by-Word Breakdown (WBW)
CREATE TABLE IF NOT EXISTS ayah_words (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ayah_id INTEGER NOT NULL,
  surah_number INTEGER NOT NULL,
  ayah_number INTEGER NOT NULL,
  word_position INTEGER NOT NULL,
  arabic_word TEXT NOT NULL,
  transliteration TEXT NOT NULL DEFAULT '',
  transliteration_bn TEXT NOT NULL DEFAULT '',
  meaning_bn TEXT NOT NULL DEFAULT '',
  meaning_en TEXT NOT NULL DEFAULT '',
  audio_url TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (ayah_id) REFERENCES ayahs(id) ON DELETE CASCADE,
  UNIQUE (ayah_id, word_position)
);

CREATE INDEX IF NOT EXISTS idx_ayah_words_ayah ON ayah_words(ayah_id, word_position);
CREATE INDEX IF NOT EXISTS idx_ayah_words_surah_ayah ON ayah_words(surah_number, ayah_number, word_position);
CREATE INDEX IF NOT EXISTS idx_ayah_words_updated ON ayah_words(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ayah_words_surah_updated ON ayah_words(surah_number, updated_at DESC);

-- 3b. Translation Sources & Multiple Translations per Ayah
CREATE TABLE IF NOT EXISTS translation_sources (
  slug TEXT PRIMARY KEY,
  external_resource_id INTEGER UNIQUE,
  language TEXT NOT NULL CHECK (language IN ('bn', 'en')),
  name_bn TEXT NOT NULL,
  name_en TEXT NOT NULL,
  author_bn TEXT NOT NULL DEFAULT '',
  author_en TEXT NOT NULL DEFAULT '',
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 10,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_translation_sources_lang
  ON translation_sources(is_active, language, sort_order);

CREATE INDEX IF NOT EXISTS idx_translation_sources_active_slug
  ON translation_sources(is_active, language ASC, sort_order ASC, slug ASC);

CREATE INDEX IF NOT EXISTS idx_translation_sources_custom
  ON translation_sources(slug)
  WHERE external_resource_id IS NULL;

CREATE TABLE IF NOT EXISTS ayah_translations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ayah_id INTEGER NOT NULL,
  surah_number INTEGER NOT NULL,
  ayah_number INTEGER NOT NULL,
  verse_key TEXT NOT NULL,
  source_slug TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('bn', 'en')),
  translation_text TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (ayah_id) REFERENCES ayahs(id) ON DELETE CASCADE,
  FOREIGN KEY (source_slug) REFERENCES translation_sources(slug) ON DELETE CASCADE,
  UNIQUE (ayah_id, source_slug)
);

CREATE INDEX IF NOT EXISTS idx_ayah_translations_surah
  ON ayah_translations(surah_number, ayah_number, source_slug);

CREATE INDEX IF NOT EXISTS idx_ayah_translations_verse_key
  ON ayah_translations(verse_key, source_slug);

CREATE INDEX IF NOT EXISTS idx_ayah_translations_source_slug
  ON ayah_translations(source_slug);

CREATE INDEX IF NOT EXISTS idx_ayah_translations_updated
  ON ayah_translations(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ayah_translations_surah_updated
  ON ayah_translations(surah_number, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ayah_translations_vk_amilus_nonempty
  ON ayah_translations(verse_key, source_slug)
  WHERE source_slug IN ('amilus_bn', 'amilus_en') AND TRIM(translation_text) <> '';

CREATE INDEX IF NOT EXISTS idx_ayah_translations_amilus_updated
  ON ayah_translations(updated_at DESC)
  WHERE source_slug IN ('amilus_bn', 'amilus_en') AND TRIM(translation_text) <> '';

-- 4. Articles / Blog
CREATE TABLE IF NOT EXISTS articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  title_bn TEXT NOT NULL DEFAULT '',
  excerpt TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Quranic Reflections',
  cover_image TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT 'আমিলুস সালিহাত সম্পাদকীয়',
  reading_time_minutes INTEGER NOT NULL DEFAULT 4,
  is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(is_published, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_category ON articles(category);
CREATE INDEX IF NOT EXISTS idx_articles_updated ON articles(updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_articles_pub_coalesce ON articles(is_published, COALESCE(published_at, created_at) DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_articles_pub_cat_coalesce ON articles(is_published, category, COALESCE(published_at, created_at) DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_articles_pub_notif_sort ON articles(is_published, COALESCE(updated_at, published_at, created_at) DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_articles_category_lower ON articles(lower(category));

-- 5. Newsletter / Email Subscribers
CREATE TABLE IF NOT EXISTS subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  preferred_language TEXT NOT NULL DEFAULT 'bn' CHECK (preferred_language IN ('bn', 'en', 'both')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'unsubscribed')),
  source TEXT NOT NULL DEFAULT 'website',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_subscribers_status ON subscribers(status);
CREATE INDEX IF NOT EXISTS idx_subscribers_created ON subscribers(created_at DESC, id DESC);

-- 6. Members & Admin Accounts (Extensible for tiers / payment gateways)
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  membership_tier TEXT NOT NULL DEFAULT 'free' CHECK (membership_tier IN ('free', 'supporter', 'patron')),
  membership_status TEXT NOT NULL DEFAULT 'active' CHECK (membership_status IN ('active', 'pending', 'cancelled', 'suspended')),
  billing_provider TEXT DEFAULT NULL,
  billing_customer_id TEXT DEFAULT NULL,
  bio TEXT NOT NULL DEFAULT '',
  preferred_reading_mode TEXT NOT NULL DEFAULT 'all',
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_members_email ON members(email);
CREATE INDEX IF NOT EXISTS idx_members_role ON members(role);
CREATE INDEX IF NOT EXISTS idx_members_created ON members(created_at DESC, id DESC);

-- 7. Server-Side Sessions (Hashed opaque session tokens)
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  member_id INTEGER,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('member', 'admin')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_member ON sessions(member_id);

-- 8. Member Bookmarks (Cloud-synced Ayah bookmarks for signed-in members)
CREATE TABLE IF NOT EXISTS member_bookmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL,
  surah_number INTEGER NOT NULL,
  ayah_number INTEGER NOT NULL,
  verse_key TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  UNIQUE (member_id, verse_key)
);

CREATE INDEX IF NOT EXISTS idx_member_bookmarks_member ON member_bookmarks(member_id);
CREATE INDEX IF NOT EXISTS idx_member_bookmarks_member_created ON member_bookmarks(member_id, created_at DESC, id DESC);
