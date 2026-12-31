-- Migration 0021: Support multiple categories per article and seed Admin official category
ALTER TABLE articles ADD COLUMN categories TEXT NOT NULL DEFAULT '[]';

UPDATE articles
SET categories = json_array(TRIM(category))
WHERE categories = '[]' AND TRIM(category) <> '';

INSERT OR IGNORE INTO article_taxonomies (kind, name)
VALUES ('category', 'আমিলুস সালিহাত/Amilus Salihat');
