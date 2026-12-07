-- Migration 0014: Allow 'bangla_qr' in donations.payment_method CHECK constraint
PRAGMA foreign_keys = OFF;

CREATE TABLE IF NOT EXISTS donations_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_no TEXT NOT NULL UNIQUE,
  fund_id INTEGER NOT NULL,
  fund_slug TEXT NOT NULL,
  fund_title TEXT NOT NULL,
  donor_name TEXT NOT NULL DEFAULT 'নাম প্রকাশে অনিচ্ছুক',
  donor_contact TEXT NOT NULL,
  donor_email TEXT NOT NULL DEFAULT '',
  donor_phone TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL CHECK (amount >= 10),
  currency TEXT NOT NULL DEFAULT 'BDT',
  frequency TEXT NOT NULL DEFAULT 'one_time' CHECK (frequency IN ('one_time', 'daily', 'monthly')),
  payment_method TEXT NOT NULL DEFAULT 'bkash' CHECK (payment_method IN ('bkash', 'nagad', 'rocket', 'bangla_qr', 'bank', 'pledge')),
  transaction_ref TEXT NOT NULL DEFAULT '',
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'verified', 'rejected')),
  note TEXT NOT NULL DEFAULT '',
  member_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (fund_id) REFERENCES donation_funds(id) ON DELETE RESTRICT,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL
);

INSERT INTO donations_new SELECT * FROM donations;
DROP TABLE donations;
ALTER TABLE donations_new RENAME TO donations;

CREATE INDEX IF NOT EXISTS idx_donations_contact ON donations(donor_contact);
CREATE INDEX IF NOT EXISTS idx_donations_status ON donations(payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_fund ON donations(fund_id);

PRAGMA foreign_keys = ON;
