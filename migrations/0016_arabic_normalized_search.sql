-- Migration 0016: Index normalized (unvocalized + Imla'i) Arabic text in ayah_search_fts
-- Enables full Arabic search with or without tashkeel/harakat, tatweel, dagger-alef, and hamza forms.

DELETE FROM ayah_search_fts;

WITH base AS (
  SELECT
    a.id,
    a.verse_key,
    a.arabic_text,
    a.transliteration,
    a.transliteration_bn,
    a.translation_bn,
    a.translation_en,
    COALESCE((SELECT GROUP_CONCAT(t.translation_text, ' ') FROM ayah_translations t WHERE t.ayah_id = a.id), '') AS extra_translations,
    COALESCE((SELECT GROUP_CONCAT(w.arabic_word, ' ') FROM ayah_words w WHERE w.ayah_id = a.id), '') AS words_arabic,
    COALESCE((SELECT GROUP_CONCAT(w.arabic_word || ' ' || w.meaning_bn || ' ' || w.meaning_en, ' ') FROM ayah_words w WHERE w.ayah_id = a.id), '') AS words_text
  FROM ayahs a
),
marks_stripped AS (
  SELECT
    *,
    REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
    REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
    REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
    REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
    REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
    REPLACE(REPLACE(
      arabic_text || ' ' || words_arabic,
      CHAR(1600), ''),
      CHAR(1611), ''),
      CHAR(1612), ''),
      CHAR(1613), ''),
      CHAR(1614), ''),
      CHAR(1615), ''),
      CHAR(1616), ''),
      CHAR(1617), ''),
      CHAR(1618), ''),
      CHAR(1619), ''),
      CHAR(1620), ''),
      CHAR(1621), ''),
      CHAR(1750), ''),
      CHAR(1751), ''),
      CHAR(1752), ''),
      CHAR(1753), ''),
      CHAR(1754), ''),
      CHAR(1755), ''),
      CHAR(1756), ''),
      CHAR(1758), ''),
      CHAR(1759), ''),
      CHAR(1760), ''),
      CHAR(1762), ''),
      CHAR(1763), ''),
      CHAR(1765), ''),
      CHAR(1766), ''),
      CHAR(1767), ''),
      CHAR(1768), ''),
      CHAR(1769), ''),
      CHAR(1770), ''),
      CHAR(1771), ''),
      CHAR(1772), '') AS _tmp_ar
  FROM base
),
marks_stripped_final AS (
  SELECT
    *,
    REPLACE(REPLACE(_tmp_ar, CHAR(1773), ''), CHAR(8207), '') AS marks_free_ar
  FROM marks_stripped
),
normalized AS (
  SELECT
    *,
    REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
      REPLACE(marks_free_ar, CHAR(1648), ''),
      CHAR(1649), CHAR(1575)),
      CHAR(1570), CHAR(1575)),
      CHAR(1571), CHAR(1575)),
      CHAR(1573), CHAR(1575)),
      CHAR(1609), CHAR(1610)),
      CHAR(1577), CHAR(1607)) AS std_ar,
    REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
      REPLACE(REPLACE(REPLACE(REPLACE(
        marks_free_ar,
        CHAR(1609) || CHAR(1648), CHAR(1609)),
        CHAR(1608) || CHAR(1648) || CHAR(1577), CHAR(1575) || CHAR(1577)),
        CHAR(1648), CHAR(1575)),
      CHAR(1649), CHAR(1575)),
      CHAR(1570), CHAR(1575)),
      CHAR(1571), CHAR(1575)),
      CHAR(1573), CHAR(1575)),
      'ءا', CHAR(1575)),
      CHAR(1609), CHAR(1610)),
      CHAR(1577), CHAR(1607)) AS imlai_ar
  FROM marks_stripped_final
)
INSERT INTO ayah_search_fts (rowid, ayah_id, search_text)
SELECT
  id,
  id,
  verse_key || ' ' || arabic_text || ' ' || transliteration || ' ' || transliteration_bn || ' ' ||
  translation_bn || ' ' || translation_en || ' ' ||
  extra_translations || ' ' || words_text || ' ' ||
  CASE WHEN imlai_ar != std_ar THEN std_ar || ' ' || imlai_ar ELSE std_ar END
FROM normalized;
