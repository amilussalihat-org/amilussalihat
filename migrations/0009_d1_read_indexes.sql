-- Migration 0009: Additional index to avoid full-table scans on ayah_translations grouped counts

CREATE INDEX IF NOT EXISTS idx_ayah_translations_source_slug
  ON ayah_translations(source_slug);
