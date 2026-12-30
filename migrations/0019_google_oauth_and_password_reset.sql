-- Migration 0019: Google OAuth identity linking & single-use password reset tokens
PRAGMA foreign_keys = ON;

ALTER TABLE members ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'email';
ALTER TABLE members ADD COLUMN google_sub TEXT DEFAULT NULL;
ALTER TABLE members ADD COLUMN avatar_url TEXT NOT NULL DEFAULT '';
ALTER TABLE members ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE members ADD COLUMN password_updated_at TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_members_google_sub ON members(google_sub);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER REFERENCES members(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_email
  ON password_reset_tokens(lower(email), created_at DESC);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires
  ON password_reset_tokens(expires_at);
