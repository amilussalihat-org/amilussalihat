-- Migration 0017: Composite and partial indexes on updated_at columns
-- Prevents full-table scans on ayah_translations (62k+), ayah_words (77k+), and ayahs (6k+)
-- when serving notifications, incremental Surah overlays, or Supabase hybrid delta syncs.

CREATE INDEX IF NOT EXISTS idx_ayah_translations_updated
  ON ayah_translations(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ayah_translations_surah_updated
  ON ayah_translations(surah_number, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ayah_words_updated
  ON ayah_words(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ayah_words_surah_updated
  ON ayah_words(surah_number, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ayahs_updated
  ON ayahs(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ayahs_surah_updated
  ON ayahs(surah_number, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ayahs_tafsir_nonempty
  ON ayahs(updated_at DESC)
  WHERE TRIM(COALESCE(tafsir_note_bn, '')) <> '' OR TRIM(COALESCE(tafsir_note_en, '')) <> '';

CREATE INDEX IF NOT EXISTS idx_quran_custom_translations_updated
  ON quran_custom_translations(updated_at DESC);
