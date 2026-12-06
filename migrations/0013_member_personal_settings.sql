-- Per-user personal settings JSON (theme, language, reciter, font sizes, reader & tafsir prefs)
ALTER TABLE members ADD COLUMN personal_settings_json TEXT NOT NULL DEFAULT '{}';
