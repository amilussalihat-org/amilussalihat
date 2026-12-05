-- Migration 0011: Dedicated "আমিলুস সালিহাত" (bn) & "Amilus Salihat" (en) translations
-- Ensures every Ayah has persistent editable bn/en editorial rows in ayah_translations.

INSERT OR IGNORE INTO translation_sources (
  slug, external_resource_id, language, name_bn, name_en, author_bn, author_en, is_default, is_active, sort_order
) VALUES
  ('amilus_bn', NULL, 'bn', 'আমিলুস সালিহাত', 'Amilus Salihat', 'নিজস্ব অনুবাদ', 'Editorial Translation', 1, 1, 0),
  ('amilus_en', NULL, 'en', 'আমিলুস সালিহাত', 'Amilus Salihat', 'নিজস্ব অনুবাদ', 'Editorial Translation', 1, 1, 0);

INSERT OR IGNORE INTO ayah_translations (
  ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text
)
SELECT id, surah_number, ayah_number, verse_key, 'amilus_bn', 'bn', ''
FROM ayahs;

INSERT OR IGNORE INTO ayah_translations (
  ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text
)
SELECT id, surah_number, ayah_number, verse_key, 'amilus_en', 'en', ''
FROM ayahs;

UPDATE quran_stats_cache
SET total_translations = (SELECT COUNT(*) FROM ayah_translations),
    updated_at = datetime('now')
WHERE id = 1;
