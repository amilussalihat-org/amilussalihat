-- Migration 0010: Precomputed Quran stats snapshot + FTS5 trigram search index
-- Eliminates 130k+ full-table scans on /api/admin/overview, /api/health, and /api/search

CREATE TABLE IF NOT EXISTS quran_stats_cache (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  total_surahs INTEGER NOT NULL DEFAULT 114,
  loaded_surahs INTEGER NOT NULL DEFAULT 0,
  total_ayahs INTEGER NOT NULL DEFAULT 0,
  total_translations INTEGER NOT NULL DEFAULT 0,
  total_words INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR REPLACE INTO quran_stats_cache (
  id, total_surahs, loaded_surahs, total_ayahs, total_translations, total_words, updated_at
)
SELECT
  1,
  (SELECT COUNT(*) FROM surahs),
  (SELECT COUNT(*) FROM surahs s WHERE EXISTS (SELECT 1 FROM ayahs a WHERE a.surah_number = s.surah_number)),
  (SELECT COUNT(*) FROM ayahs),
  (SELECT COUNT(*) FROM ayah_translations),
  (SELECT COUNT(*) FROM ayah_words),
  datetime('now');

CREATE VIRTUAL TABLE IF NOT EXISTS ayah_search_fts USING fts5(
  ayah_id UNINDEXED,
  search_text,
  tokenize='trigram'
);

INSERT INTO ayah_search_fts (ayah_id, search_text)
SELECT
  a.id,
  a.verse_key || ' ' || a.arabic_text || ' ' || a.transliteration || ' ' || a.transliteration_bn || ' ' ||
  a.translation_bn || ' ' || a.translation_en || ' ' ||
  COALESCE((SELECT GROUP_CONCAT(t.translation_text, ' ') FROM ayah_translations t WHERE t.ayah_id = a.id), '') || ' ' ||
  COALESCE((SELECT GROUP_CONCAT(w.arabic_word || ' ' || w.meaning_bn || ' ' || w.meaning_en, ' ') FROM ayah_words w WHERE w.ayah_id = a.id), '')
FROM ayahs a;
