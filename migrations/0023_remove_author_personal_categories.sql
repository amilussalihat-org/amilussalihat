-- Migration 0023: Remove legacy auto-created Author personal-name categories from article_taxonomies
DELETE FROM article_taxonomies
WHERE kind = 'category'
  AND lower(trim(name)) IN (
    SELECT lower(trim(full_name))
    FROM members
    WHERE role = 'author'
      AND trim(full_name) != ''
      AND lower(replace(trim(full_name), ' ', '')) NOT IN (
        'আমিলুসসালিহাত/amilussalihat',
        'amilussalihat/আমিলুসসালিহাত',
        'আমিলুসসালিহাত',
        'amilussalihat'
      )
  );
