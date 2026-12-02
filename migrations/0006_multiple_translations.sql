-- Migration 0006: Normalized multiple Bengali & English Quran translations stored in D1
PRAGMA foreign_keys = ON;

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

INSERT OR IGNORE INTO translation_sources (
  slug, external_resource_id, language, name_bn, name_en, author_bn, author_en, is_default, is_active, sort_order
) VALUES
  ('taisirul', 161, 'bn', 'তায়সীরুল কুরআন', 'Taisirul Quran', 'তাওহীদ পাবলিকেশন', 'Tawheed Publication', 1, 1, 1),
  ('mujibur', 163, 'bn', 'শায়খ মুজিবুর রহমান', 'Sheikh Mujibur Rahman', 'দারুসসালাম পাবলিকেশন', 'Darussalaam Publication', 1, 1, 2),
  ('rawai', 162, 'bn', 'রাওয়াই আল-বায়ান', 'Rawai Al-bayan', 'বায়ান ফাউন্ডেশন', 'Bayaan Foundation', 0, 1, 3),
  ('zakaria', 213, 'bn', 'ড. আবু বকর মুহাম্মাদ যাকারিয়া', 'Dr. Abu Bakr Muhammad Zakaria', 'বাদশাহ ফাহদ কমপ্লেক্স', 'King Fahd Quran Complex', 0, 1, 4),
  ('saheeh', 20, 'en', 'সহীহ ইন্টারন্যাশনাল', 'Saheeh International', 'সহীহ ইন্টারন্যাশনাল', 'Saheeh International', 1, 1, 1),
  ('haleem', 85, 'en', 'এম.এ.এস. আবদেল হালিম', 'M.A.S. Abdel Haleem', 'প্রফেসর আবদেল হালিম', 'Abdul Haleem', 1, 1, 2),
  ('usmani', 84, 'en', 'মুফতী তাকী উসমানী', 'Mufti Taqi Usmani', 'মুফতী মুহাম্মাদ তাকী উসমানী', 'Mufti Taqi Usmani', 0, 1, 3),
  ('yusufali', 22, 'en', 'আবদুল্লাহ ইউসুফ আলী', 'A. Yusuf Ali', 'আল্লামা আবদুল্লাহ ইউসুফ আলী', 'Abdullah Yusuf Ali', 0, 1, 4);

-- Backfill existing ayahs primary Bengali & English translations into ayah_translations
INSERT OR IGNORE INTO ayah_translations (
  ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text
)
SELECT id, surah_number, ayah_number, verse_key, 'taisirul', 'bn', translation_bn
FROM ayahs
WHERE TRIM(translation_bn) <> '';

INSERT OR IGNORE INTO ayah_translations (
  ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text
)
SELECT id, surah_number, ayah_number, verse_key, 'saheeh', 'en', translation_en
FROM ayahs
WHERE TRIM(translation_en) <> '';
