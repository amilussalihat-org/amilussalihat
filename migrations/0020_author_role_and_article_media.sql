-- Migration 0020: Support 'author' role privilege and article author ownership + featured YouTube video link
PRAGMA foreign_keys = OFF;

-- 1. Rebuild members table to allow role IN ('member', 'author', 'admin') while preserving all existing rows & columns
CREATE TABLE IF NOT EXISTS members_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'author', 'admin')),
  membership_tier TEXT NOT NULL DEFAULT 'free' CHECK (membership_tier IN ('free', 'supporter', 'patron')),
  membership_status TEXT NOT NULL DEFAULT 'active' CHECK (membership_status IN ('active', 'pending', 'cancelled', 'suspended')),
  billing_provider TEXT DEFAULT NULL,
  billing_customer_id TEXT DEFAULT NULL,
  bio TEXT NOT NULL DEFAULT '',
  preferred_reading_mode TEXT NOT NULL DEFAULT 'all',
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  personal_settings_json TEXT NOT NULL DEFAULT '{}',
  auth_provider TEXT NOT NULL DEFAULT 'email',
  google_sub TEXT DEFAULT NULL,
  avatar_url TEXT NOT NULL DEFAULT '',
  email_verified INTEGER NOT NULL DEFAULT 0,
  password_updated_at TEXT DEFAULT NULL
);

INSERT INTO members_new (
  id, email, full_name, password_hash, role, membership_tier, membership_status,
  billing_provider, billing_customer_id, bio, preferred_reading_mode,
  last_login_at, created_at, updated_at, personal_settings_json,
  auth_provider, google_sub, avatar_url, email_verified, password_updated_at
)
SELECT
  id, email, full_name, password_hash, role, membership_tier, membership_status,
  billing_provider, billing_customer_id, bio, preferred_reading_mode,
  last_login_at, created_at, updated_at,
  COALESCE(personal_settings_json, '{}'),
  COALESCE(auth_provider, 'email'),
  google_sub,
  COALESCE(avatar_url, ''),
  COALESCE(email_verified, 0),
  password_updated_at
FROM members;

DROP TABLE members;
ALTER TABLE members_new RENAME TO members;

CREATE INDEX IF NOT EXISTS idx_members_email ON members(email);
CREATE INDEX IF NOT EXISTS idx_members_role ON members(role);
CREATE INDEX IF NOT EXISTS idx_members_created ON members(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_members_google_sub ON members(google_sub);

-- 2. Rebuild sessions table to allow role IN ('member', 'author', 'admin')
CREATE TABLE IF NOT EXISTS sessions_new (
  id TEXT PRIMARY KEY,
  member_id INTEGER,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('member', 'author', 'admin')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

INSERT INTO sessions_new (id, member_id, email, full_name, role, expires_at, created_at)
SELECT id, member_id, email, full_name, role, expires_at, created_at FROM sessions;

DROP TABLE sessions;
ALTER TABLE sessions_new RENAME TO sessions;

CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_member ON sessions(member_id);

-- 3. Add author ownership & optional featured YouTube video URL to articles
ALTER TABLE articles ADD COLUMN author_member_id INTEGER DEFAULT NULL;
ALTER TABLE articles ADD COLUMN video_url TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_articles_author_member ON articles(author_member_id, updated_at DESC, id DESC);

PRAGMA foreign_keys = ON;
