export const SUPABASE_SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS members (
    id BIGSERIAL PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
    membership_tier TEXT NOT NULL DEFAULT 'free' CHECK (membership_tier IN ('free', 'supporter', 'patron')),
    membership_status TEXT NOT NULL DEFAULT 'active' CHECK (membership_status IN ('active', 'pending', 'cancelled', 'suspended')),
    billing_provider TEXT DEFAULT NULL,
    billing_customer_id TEXT DEFAULT NULL,
    bio TEXT NOT NULL DEFAULT '',
    preferred_reading_mode TEXT NOT NULL DEFAULT 'all',
    personal_settings_json TEXT NOT NULL DEFAULT '{}',
    last_login_at TEXT,
    created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_members_email ON members(email)`,
  `CREATE INDEX IF NOT EXISTS idx_members_role ON members(role)`,

  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    member_id BIGINT REFERENCES members(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL CHECK (role IN ('member', 'admin')),
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at)`,

  `CREATE TABLE IF NOT EXISTS member_bookmarks (
    id BIGSERIAL PRIMARY KEY,
    member_id BIGINT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    surah_number INTEGER NOT NULL,
    ayah_number INTEGER NOT NULL,
    verse_key TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    UNIQUE (member_id, verse_key)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_member_bookmarks_member ON member_bookmarks(member_id)`,

  `CREATE TABLE IF NOT EXISTS subscribers (
    id BIGSERIAL PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL DEFAULT '',
    preferred_language TEXT NOT NULL DEFAULT 'bn' CHECK (preferred_language IN ('bn', 'en', 'both')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'unsubscribed')),
    source TEXT NOT NULL DEFAULT 'website',
    created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_subscribers_status ON subscribers(status)`,

  `CREATE TABLE IF NOT EXISTS articles (
    id BIGSERIAL PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    title_bn TEXT NOT NULL DEFAULT '',
    excerpt TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Quranic Reflections',
    tags TEXT NOT NULL DEFAULT '[]',
    cover_image TEXT NOT NULL DEFAULT '',
    author_name TEXT NOT NULL DEFAULT 'আমিলুস সালিহাত সম্পাদকীয়',
    reading_time_minutes INTEGER NOT NULL DEFAULT 4,
    is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
    published_at TEXT,
    created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  )`,
  `ALTER TABLE articles ADD COLUMN IF NOT EXISTS tags TEXT NOT NULL DEFAULT '[]'`,
  `CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(is_published, published_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_articles_category ON articles(category)`,
  `CREATE TABLE IF NOT EXISTS site_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  )`,
  `CREATE TABLE IF NOT EXISTS article_taxonomies (
    id BIGSERIAL PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('category', 'tag')),
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    UNIQUE (kind, name)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_article_taxonomies_kind ON article_taxonomies(kind, name)`,

  `CREATE TABLE IF NOT EXISTS article_comments (
    id BIGSERIAL PRIMARY KEY,
    article_id BIGINT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    author_email TEXT NOT NULL DEFAULT '',
    member_id BIGINT REFERENCES members(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending', 'hidden')),
    challenge_nonce TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_article_comments_article_status ON article_comments(article_id, status, created_at DESC, id DESC)`,

  `CREATE TABLE IF NOT EXISTS donation_funds (
    id BIGSERIAL PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title_bn TEXT NOT NULL,
    title_en TEXT NOT NULL,
    description_bn TEXT NOT NULL,
    description_en TEXT NOT NULL DEFAULT '',
    quran_ref TEXT NOT NULL,
    quran_ayah_ar TEXT NOT NULL DEFAULT '',
    quran_ayah_bn TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('education', 'welfare', 'dawah', 'zakat', 'emergency', 'general')),
    target_amount BIGINT NOT NULL DEFAULT 0,
    raised_amount BIGINT NOT NULL DEFAULT 0,
    suggested_amounts TEXT NOT NULL DEFAULT '[500,1000,3000,5000]',
    is_featured INTEGER NOT NULL DEFAULT 1 CHECK (is_featured IN (0, 1)),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_donation_funds_active ON donation_funds(is_active, sort_order)`,

  `CREATE TABLE IF NOT EXISTS social_activities (
    id BIGSERIAL PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title_bn TEXT NOT NULL,
    title_en TEXT NOT NULL,
    pillar TEXT NOT NULL CHECK (pillar IN ('education', 'service', 'dawah')),
    summary_bn TEXT NOT NULL,
    details_bn TEXT NOT NULL DEFAULT '',
    quran_ref TEXT NOT NULL,
    quran_verse_bn TEXT NOT NULL DEFAULT '',
    beneficiary_count INTEGER NOT NULL DEFAULT 0,
    location_bn TEXT NOT NULL DEFAULT 'সারা বাংলাদেশ',
    status TEXT NOT NULL DEFAULT 'ongoing' CHECK (status IN ('ongoing', 'upcoming', 'completed')),
    fund_slug TEXT NOT NULL DEFAULT '',
    is_featured INTEGER NOT NULL DEFAULT 1 CHECK (is_featured IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_social_activities_pillar ON social_activities(pillar, sort_order)`,

  `CREATE TABLE IF NOT EXISTS donations (
    id BIGSERIAL PRIMARY KEY,
    receipt_no TEXT NOT NULL UNIQUE,
    fund_id BIGINT NOT NULL REFERENCES donation_funds(id) ON DELETE RESTRICT,
    fund_slug TEXT NOT NULL,
    fund_title TEXT NOT NULL,
    donor_name TEXT NOT NULL DEFAULT 'নাম প্রকাশে অনিচ্ছুক',
    donor_contact TEXT NOT NULL,
    donor_email TEXT NOT NULL DEFAULT '',
    donor_phone TEXT NOT NULL DEFAULT '',
    amount BIGINT NOT NULL CHECK (amount >= 10),
    currency TEXT NOT NULL DEFAULT 'BDT',
    frequency TEXT NOT NULL DEFAULT 'one_time' CHECK (frequency IN ('one_time', 'daily', 'monthly')),
    payment_method TEXT NOT NULL DEFAULT 'bkash' CHECK (payment_method IN ('bkash', 'nagad', 'rocket', 'bangla_qr', 'bank', 'pledge')),
    transaction_ref TEXT NOT NULL DEFAULT '',
    payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'verified', 'rejected')),
    note TEXT NOT NULL DEFAULT '',
    member_id BIGINT REFERENCES members(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_donations_contact ON donations(donor_contact)`,
  `CREATE INDEX IF NOT EXISTS idx_donations_status ON donations(payment_status, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_donations_fund ON donations(fund_id)`,
  `ALTER TABLE donations DROP CONSTRAINT IF EXISTS donations_payment_method_check`,
  `ALTER TABLE donations ADD CONSTRAINT donations_payment_method_check CHECK (payment_method IN ('bkash', 'nagad', 'rocket', 'bangla_qr', 'bank', 'pledge'))`,

  `CREATE TABLE IF NOT EXISTS volunteers (
    id BIGSERIAL PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    district TEXT NOT NULL DEFAULT '',
    skills TEXT NOT NULL DEFAULT '',
    role_interest TEXT NOT NULL DEFAULT 'field_relief' CHECK (role_interest IN ('field_relief', 'quran_teaching', 'dawah_media', 'tech_admin', 'medical')),
    availability TEXT NOT NULL DEFAULT 'weekends',
    motivation TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'active')),
    created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_volunteers_status ON volunteers(status, created_at DESC)`,

  `ALTER TABLE members ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE sessions ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE member_bookmarks ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE subscribers ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE articles ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE article_comments ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE donation_funds ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE social_activities ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE donations ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE volunteers ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE article_taxonomies ENABLE ROW LEVEL SECURITY`,

  // Hybrid Quran Editorial Overlays & Notifications Delta (reduces public D1 reads to 0)
  `CREATE TABLE IF NOT EXISTS translation_sources (
    slug TEXT PRIMARY KEY,
    external_resource_id INTEGER,
    language TEXT NOT NULL CHECK (language IN ('bn', 'en')),
    name_bn TEXT NOT NULL,
    name_en TEXT NOT NULL,
    author_bn TEXT NOT NULL DEFAULT '',
    author_en TEXT NOT NULL DEFAULT '',
    is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 10,
    created_at TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS idx_translation_sources_active ON translation_sources(is_active, language, sort_order, slug)`,

  `CREATE TABLE IF NOT EXISTS quran_surah_overlay_flags (
    surah_number INTEGER PRIMARY KEY,
    has_custom_translations INTEGER NOT NULL DEFAULT 0,
    has_edited_ayahs INTEGER NOT NULL DEFAULT 0,
    has_full_edits INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT ''
  )`,

  `CREATE TABLE IF NOT EXISTS quran_custom_translations (
    ayah_id BIGINT NOT NULL,
    surah_number INTEGER NOT NULL,
    ayah_number INTEGER NOT NULL,
    verse_key TEXT NOT NULL,
    source_slug TEXT NOT NULL,
    language TEXT NOT NULL CHECK (language IN ('bn', 'en')),
    translation_text TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (ayah_id, source_slug)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pg_quran_custom_trans_surah ON quran_custom_translations(surah_number, ayah_number)`,
  `CREATE INDEX IF NOT EXISTS idx_pg_quran_custom_trans_vk ON quran_custom_translations(verse_key)`,
  `CREATE INDEX IF NOT EXISTS idx_pg_quran_custom_trans_updated ON quran_custom_translations(updated_at DESC)`,

  `CREATE TABLE IF NOT EXISTS quran_edited_surahs (
    surah_number INTEGER PRIMARY KEY,
    name_arabic TEXT NOT NULL,
    name_simple TEXT NOT NULL,
    name_english TEXT NOT NULL,
    name_bengali TEXT NOT NULL,
    revelation_place TEXT NOT NULL CHECK (revelation_place IN ('makkah', 'madinah')),
    revelation_order INTEGER NOT NULL DEFAULT 1,
    bismillah_pre INTEGER NOT NULL DEFAULT 1,
    ayah_count INTEGER NOT NULL DEFAULT 0,
    summary_bn TEXT NOT NULL DEFAULT '',
    summary_en TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
  )`,

  `CREATE TABLE IF NOT EXISTS quran_edited_ayahs (
    id BIGINT PRIMARY KEY,
    surah_number INTEGER NOT NULL,
    ayah_number INTEGER NOT NULL,
    verse_key TEXT NOT NULL UNIQUE,
    arabic_text TEXT NOT NULL,
    transliteration TEXT NOT NULL DEFAULT '',
    transliteration_bn TEXT NOT NULL DEFAULT '',
    translation_bn TEXT NOT NULL DEFAULT '',
    translation_en TEXT NOT NULL DEFAULT '',
    tafsir_note_bn TEXT NOT NULL DEFAULT '',
    tafsir_note_en TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pg_quran_edited_ayahs_surah ON quran_edited_ayahs(surah_number, ayah_number)`,
  `CREATE INDEX IF NOT EXISTS idx_pg_quran_edited_ayahs_updated ON quran_edited_ayahs(updated_at DESC)`,

  `CREATE TABLE IF NOT EXISTS quran_edited_translations (
    ayah_id BIGINT NOT NULL,
    surah_number INTEGER NOT NULL,
    ayah_number INTEGER NOT NULL,
    verse_key TEXT NOT NULL,
    source_slug TEXT NOT NULL,
    language TEXT NOT NULL CHECK (language IN ('bn', 'en')),
    translation_text TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (ayah_id, source_slug)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pg_quran_edited_trans_surah ON quran_edited_translations(surah_number, ayah_number)`,
  `CREATE INDEX IF NOT EXISTS idx_pg_quran_edited_trans_updated ON quran_edited_translations(updated_at DESC)`,

  `CREATE TABLE IF NOT EXISTS quran_edited_words (
    id BIGINT PRIMARY KEY,
    ayah_id BIGINT NOT NULL,
    surah_number INTEGER NOT NULL,
    ayah_number INTEGER NOT NULL,
    word_position INTEGER NOT NULL,
    arabic_word TEXT NOT NULL,
    transliteration TEXT NOT NULL DEFAULT '',
    transliteration_bn TEXT NOT NULL DEFAULT '',
    meaning_bn TEXT NOT NULL DEFAULT '',
    meaning_en TEXT NOT NULL DEFAULT '',
    audio_url TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pg_quran_edited_words_surah ON quran_edited_words(surah_number, ayah_number, word_position)`,

  `CREATE TABLE IF NOT EXISTS quran_overlay_meta (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    cutoff TEXT NOT NULL,
    total_surahs INTEGER NOT NULL DEFAULT 114,
    loaded_surahs INTEGER NOT NULL DEFAULT 114,
    total_ayahs INTEGER NOT NULL DEFAULT 6236,
    total_translations INTEGER NOT NULL DEFAULT 62360,
    total_words INTEGER NOT NULL DEFAULT 77429,
    synced_at TEXT NOT NULL DEFAULT ''
  )`,

  `ALTER TABLE translation_sources ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE quran_surah_overlay_flags ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE quran_custom_translations ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE quran_edited_surahs ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE quran_edited_ayahs ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE quran_edited_translations ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE quran_edited_words ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE quran_overlay_meta ENABLE ROW LEVEL SECURITY`,

  `CREATE TABLE IF NOT EXISTS translation_cache (
    cache_key TEXT PRIMARY KEY,
    translated_text TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  )`,
  `ALTER TABLE translation_cache ENABLE ROW LEVEL SECURITY`,

  `CREATE TABLE IF NOT EXISTS quran_ayah_search (
    ayah_id INTEGER PRIMARY KEY,
    surah_number INTEGER NOT NULL,
    ayah_number INTEGER NOT NULL,
    verse_key TEXT NOT NULL UNIQUE,
    arabic_text TEXT NOT NULL,
    transliteration TEXT NOT NULL DEFAULT '',
    transliteration_bn TEXT NOT NULL DEFAULT '',
    translation_bn TEXT NOT NULL DEFAULT '',
    translation_en TEXT NOT NULL DEFAULT '',
    search_text TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pg_quran_search_surah ON quran_ayah_search(surah_number, ayah_number)`,
  `ALTER TABLE quran_ayah_search ENABLE ROW LEVEL SECURITY`,
];

export const SUPABASE_SEQUENCE_TABLES: readonly string[] = [
  "members",
  "member_bookmarks",
  "subscribers",
  "articles",
  "article_taxonomies",
  "article_comments",
  "donation_funds",
  "social_activities",
  "donations",
  "volunteers",
];
