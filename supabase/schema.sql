-- Model A Split Hybrid: Supabase PostgreSQL Schema for User, Community, CMS & Welfare tables.
-- Static Quran, Words, Base Translations, Tafsir CDN & Search FTS5 remain on Cloudflare Assets + D1 Edge.

CREATE TABLE IF NOT EXISTS members (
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
);

CREATE INDEX IF NOT EXISTS idx_members_email ON members(email);
CREATE INDEX IF NOT EXISTS idx_members_role ON members(role);
CREATE INDEX IF NOT EXISTS idx_members_created ON members(created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  member_id BIGINT REFERENCES members(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('member', 'admin')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_member ON sessions(member_id);

CREATE TABLE IF NOT EXISTS member_bookmarks (
  id BIGSERIAL PRIMARY KEY,
  member_id BIGINT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  surah_number INTEGER NOT NULL,
  ayah_number INTEGER NOT NULL,
  verse_key TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
  UNIQUE (member_id, verse_key)
);

CREATE INDEX IF NOT EXISTS idx_member_bookmarks_member ON member_bookmarks(member_id);
CREATE INDEX IF NOT EXISTS idx_member_bookmarks_member_created ON member_bookmarks(member_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS subscribers (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  preferred_language TEXT NOT NULL DEFAULT 'bn' CHECK (preferred_language IN ('bn', 'en', 'both')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'unsubscribed')),
  source TEXT NOT NULL DEFAULT 'website',
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_subscribers_status ON subscribers(status);
CREATE INDEX IF NOT EXISTS idx_subscribers_created ON subscribers(created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS articles (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  title_bn TEXT NOT NULL DEFAULT '',
  excerpt TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Quranic Reflections',
  cover_image TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT 'আমিলুস সালিহাত সম্পাদকীয়',
  reading_time_minutes INTEGER NOT NULL DEFAULT 4,
  is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(is_published, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_category ON articles(category);
CREATE INDEX IF NOT EXISTS idx_articles_updated ON articles(updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_articles_pub_coalesce ON articles(is_published, COALESCE(published_at, created_at) DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_articles_pub_cat_coalesce ON articles(is_published, category, COALESCE(published_at, created_at) DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_articles_pub_notif_sort ON articles(is_published, COALESCE(updated_at, published_at, created_at) DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_articles_category_lower ON articles(lower(category));

CREATE TABLE IF NOT EXISTS article_comments (
  id BIGSERIAL PRIMARY KEY,
  article_id BIGINT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_email TEXT NOT NULL DEFAULT '',
  member_id BIGINT REFERENCES members(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending', 'hidden')),
  challenge_nonce TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_article_comments_article_status
  ON article_comments(article_id, status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_article_comments_created
  ON article_comments(created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS donation_funds (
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
);

CREATE INDEX IF NOT EXISTS idx_donation_funds_active ON donation_funds(is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_donation_funds_order ON donation_funds(sort_order ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_donation_funds_active_featured ON donation_funds(is_active, is_featured, sort_order ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_donation_funds_active_category ON donation_funds(is_active, category, sort_order ASC, id ASC);

CREATE TABLE IF NOT EXISTS social_activities (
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
);

CREATE INDEX IF NOT EXISTS idx_social_activities_pillar ON social_activities(pillar, sort_order);
CREATE INDEX IF NOT EXISTS idx_social_activities_order ON social_activities(sort_order ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_social_activities_featured ON social_activities(is_featured, sort_order ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_social_activities_pillar_featured ON social_activities(pillar, is_featured, sort_order ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_social_activities_fund_slug ON social_activities(fund_slug, sort_order ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_social_activities_updated ON social_activities(COALESCE(updated_at, created_at) DESC, id DESC);

CREATE TABLE IF NOT EXISTS donations (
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
  payment_method TEXT NOT NULL DEFAULT 'bkash' CHECK (payment_method IN ('bkash', 'nagad', 'rocket', 'bank', 'pledge')),
  transaction_ref TEXT NOT NULL DEFAULT '',
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'verified', 'rejected')),
  note TEXT NOT NULL DEFAULT '',
  member_id BIGINT REFERENCES members(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_donations_contact ON donations(donor_contact);
CREATE INDEX IF NOT EXISTS idx_donations_status ON donations(payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_fund ON donations(fund_id);
CREATE INDEX IF NOT EXISTS idx_donations_created ON donations(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_donations_contact_lower ON donations(lower(donor_contact), created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_email_lower ON donations(lower(donor_email), created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_phone ON donations(donor_phone, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_member ON donations(member_id);

CREATE TABLE IF NOT EXISTS volunteers (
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
);

CREATE INDEX IF NOT EXISTS idx_volunteers_status ON volunteers(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_volunteers_created ON volunteers(created_at DESC, id DESC);

-- Enable Row-Level Security on all sensitive tables so public PostgREST anon keys cannot access data directly.
-- Server-side Workers connecting via Hyperdrive authenticate as postgres and operate strictly server-side.
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE article_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE donation_funds ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteers ENABLE ROW LEVEL SECURITY;
