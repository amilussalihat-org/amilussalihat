-- Migration 0018: Covering, expression, and partial D1 indexes to eliminate full-table scans
-- and TEMP B-TREE sorts across articles, taxonomies, welfare/donations, community, and Quran overlays.

-- 1. Articles (feeds, category/case-insensitive filters, notification order, covering taxonomy scans)
CREATE INDEX IF NOT EXISTS idx_articles_updated
  ON articles(updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_articles_pub_coalesce
  ON articles(is_published, COALESCE(published_at, created_at) DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_articles_pub_cat_coalesce
  ON articles(is_published, category, COALESCE(published_at, created_at) DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_articles_pub_notif_sort
  ON articles(is_published, COALESCE(updated_at, published_at, created_at) DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_articles_pub_cat_tags
  ON articles(is_published, category, tags);

CREATE INDEX IF NOT EXISTS idx_articles_all_cat_tags
  ON articles(category, tags);

CREATE INDEX IF NOT EXISTS idx_articles_category_lower
  ON articles(lower(category));

-- 2. Article taxonomies (alphabetical list + case-insensitive delete/lookup)
CREATE INDEX IF NOT EXISTS idx_article_taxonomies_name_kind
  ON article_taxonomies(name ASC, kind);

CREATE INDEX IF NOT EXISTS idx_article_taxonomies_kind_lower
  ON article_taxonomies(kind, lower(name));

-- 3. Article comments (global admin chronological feed)
CREATE INDEX IF NOT EXISTS idx_article_comments_created
  ON article_comments(created_at DESC, id DESC);

-- 4. Donation funds (admin ordering + active featured/category filters)
CREATE INDEX IF NOT EXISTS idx_donation_funds_order
  ON donation_funds(sort_order ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_donation_funds_active_featured
  ON donation_funds(is_active, is_featured, sort_order ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_donation_funds_active_category
  ON donation_funds(is_active, category, sort_order ASC, id ASC);

-- 5. Social activities (featured, pillar, fund_slug, chronological notifications)
CREATE INDEX IF NOT EXISTS idx_social_activities_order
  ON social_activities(sort_order ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_social_activities_featured
  ON social_activities(is_featured, sort_order ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_social_activities_pillar_featured
  ON social_activities(pillar, is_featured, sort_order ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_social_activities_fund_slug
  ON social_activities(fund_slug, sort_order ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_social_activities_updated
  ON social_activities(COALESCE(updated_at, created_at) DESC, id DESC);

-- 6. Donations (admin feed + case-insensitive multi-column donor lookup + member FK)
CREATE INDEX IF NOT EXISTS idx_donations_created
  ON donations(created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_donations_contact_lower
  ON donations(lower(donor_contact), created_at DESC);

CREATE INDEX IF NOT EXISTS idx_donations_email_lower
  ON donations(lower(donor_email), created_at DESC);

CREATE INDEX IF NOT EXISTS idx_donations_phone
  ON donations(donor_phone, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_donations_member
  ON donations(member_id);

-- 7. Volunteers, subscribers, members, sessions & member bookmarks
CREATE INDEX IF NOT EXISTS idx_volunteers_created
  ON volunteers(created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_subscribers_created
  ON subscribers(created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_members_created
  ON members(created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_sessions_member
  ON sessions(member_id);

CREATE INDEX IF NOT EXISTS idx_member_bookmarks_member_created
  ON member_bookmarks(member_id, created_at DESC, id DESC);

-- 8. Translation sources, Surahs & compact Quran overlay partial/covering indexes
CREATE INDEX IF NOT EXISTS idx_translation_sources_active_slug
  ON translation_sources(is_active, language ASC, sort_order ASC, slug ASC);

CREATE INDEX IF NOT EXISTS idx_translation_sources_custom
  ON translation_sources(slug)
  WHERE external_resource_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_surahs_updated
  ON surahs(updated_at DESC, surah_number ASC);

CREATE INDEX IF NOT EXISTS idx_quran_custom_translations_vk_src
  ON quran_custom_translations(verse_key, source_slug);

CREATE INDEX IF NOT EXISTS idx_quran_custom_translations_updated_nonempty
  ON quran_custom_translations(updated_at DESC)
  WHERE TRIM(translation_text) <> '';

CREATE INDEX IF NOT EXISTS idx_ayah_translations_vk_amilus_nonempty
  ON ayah_translations(verse_key, source_slug)
  WHERE source_slug IN ('amilus_bn', 'amilus_en') AND TRIM(translation_text) <> '';

CREATE INDEX IF NOT EXISTS idx_ayah_translations_amilus_updated
  ON ayah_translations(updated_at DESC)
  WHERE source_slug IN ('amilus_bn', 'amilus_en') AND TRIM(translation_text) <> '';

CREATE INDEX IF NOT EXISTS idx_ayahs_surah_tafsir_nonempty
  ON ayahs(surah_number, ayah_number ASC)
  WHERE TRIM(COALESCE(tafsir_note_bn, '')) <> '' OR TRIM(COALESCE(tafsir_note_en, '')) <> '';
