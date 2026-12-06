-- Migration 0012: Lightweight D1 overlay manifest & custom editorial translations cache
-- Eliminates per-Surah 2,860+ row scans on ayah_translations and 286+ row scans on ayahs.

CREATE TABLE IF NOT EXISTS quran_surah_overlay_flags (
  surah_number INTEGER PRIMARY KEY,
  has_custom_translations INTEGER NOT NULL DEFAULT 0,
  has_edited_ayahs INTEGER NOT NULL DEFAULT 0,
  has_full_edits INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quran_custom_translations (
  ayah_id INTEGER NOT NULL,
  surah_number INTEGER NOT NULL,
  ayah_number INTEGER NOT NULL,
  verse_key TEXT NOT NULL,
  source_slug TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('bn', 'en')),
  translation_text TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (ayah_id, source_slug)
);

CREATE INDEX IF NOT EXISTS idx_quran_custom_translations_surah
  ON quran_custom_translations(surah_number, ayah_number);

CREATE INDEX IF NOT EXISTS idx_quran_custom_translations_vk
  ON quran_custom_translations(verse_key);

-- Backfill non-empty custom editorial translations only (external_resource_id IS NULL)
INSERT OR REPLACE INTO quran_custom_translations (
  ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
)
SELECT
  at.ayah_id,
  at.surah_number,
  at.ayah_number,
  at.verse_key,
  at.source_slug,
  at.language,
  at.translation_text,
  COALESCE(at.updated_at, datetime('now'))
FROM ayah_translations at
WHERE at.source_slug IN (
  SELECT slug FROM translation_sources WHERE external_resource_id IS NULL
)
  AND TRIM(at.translation_text) <> '';

-- Flag only Surahs that actually have custom editorial translations or tafsir notes.
-- Static CDN JSON already captures all prior metadata/word snapshots; future admin mutations update flags directly.
INSERT OR REPLACE INTO quran_surah_overlay_flags (
  surah_number, has_custom_translations, has_edited_ayahs, has_full_edits, updated_at
)
SELECT
  s.surah_number,
  CASE WHEN EXISTS (
    SELECT 1 FROM quran_custom_translations c WHERE c.surah_number = s.surah_number
  ) THEN 1 ELSE 0 END,
  CASE WHEN EXISTS (
    SELECT 1 FROM ayahs a
    WHERE a.surah_number = s.surah_number
      AND (TRIM(a.tafsir_note_bn) <> '' OR TRIM(a.tafsir_note_en) <> '')
  ) THEN 1 ELSE 0 END,
  0,
  datetime('now')
FROM surahs s
WHERE EXISTS (SELECT 1 FROM quran_custom_translations c WHERE c.surah_number = s.surah_number)
   OR EXISTS (
     SELECT 1 FROM ayahs a
     WHERE a.surah_number = s.surah_number
       AND (TRIM(a.tafsir_note_bn) <> '' OR TRIM(a.tafsir_note_en) <> '')
   );
