import {
  DEFAULT_SOCIAL_LINKS,
  SOCIAL_LINKS_SETTING_KEY,
  type SocialLinksSettings,
  parseArticleTags,
  parseSocialLinksJson,
  sanitizeSocialLinks,
  serializeArticleTags,
} from "../../shared/site-settings";
import {
  PAGE_COPY_SETTING_KEY,
  type PageCopySettings,
  parsePageCopyJson,
  sanitizePageCopySettings,
} from "../../shared/page-copy";
import type { HybridDb } from "./hybrid-db";
import { isMissingTableError } from "./quran-hydrator";

function isMissingColumnOrTableError(err: unknown): boolean {
  if (isMissingTableError(err)) return true;
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /no such column|does not exist|42703|42P01/i.test(msg);
}

export async function runWithSiteSettingsTable<T>(
  db: HybridDb,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isMissingColumnOrTableError(err)) throw err;
    await db.run(
      `CREATE TABLE IF NOT EXISTS site_settings (
         setting_key TEXT PRIMARY KEY,
         setting_value TEXT NOT NULL DEFAULT '{}',
         updated_at TEXT NOT NULL DEFAULT ''
       )`
    );
    return await fn();
  }
}

export async function runWithTaxonomiesTable<T>(
  db: HybridDb,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isMissingColumnOrTableError(err)) throw err;
    await db.run(
      `CREATE TABLE IF NOT EXISTS article_taxonomies (
         id ${db.isPostgres ? "BIGSERIAL PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT"},
         kind TEXT NOT NULL CHECK (kind IN ('category', 'tag')),
         name TEXT NOT NULL,
         created_at TEXT NOT NULL DEFAULT '',
         UNIQUE (kind, name)
       )`
    );
    return await fn();
  }
}

export async function loadSocialLinks(db: HybridDb): Promise<SocialLinksSettings> {
  try {
    const row = await runWithSiteSettingsTable(db, () =>
      db.first<{ setting_value: string }>(
        "SELECT setting_value FROM site_settings WHERE setting_key = ?",
        [SOCIAL_LINKS_SETTING_KEY]
      )
    );
    if (!row) return { ...DEFAULT_SOCIAL_LINKS };
    return parseSocialLinksJson(row.setting_value);
  } catch {
    return { ...DEFAULT_SOCIAL_LINKS };
  }
}

export async function saveSocialLinks(
  db: HybridDb,
  input: Partial<SocialLinksSettings>
): Promise<SocialLinksSettings> {
  const sanitized = sanitizeSocialLinks(input);
  const nowIso = db.now();
  await runWithSiteSettingsTable(db, () =>
    db.run(
      `INSERT INTO site_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(setting_key) DO UPDATE SET
         setting_value = excluded.setting_value,
         updated_at = excluded.updated_at`,
      [SOCIAL_LINKS_SETTING_KEY, JSON.stringify(sanitized), nowIso]
    )
  );
  return sanitized;
}

export async function loadPageCopy(db: HybridDb): Promise<PageCopySettings> {
  try {
    const row = await runWithSiteSettingsTable(db, () =>
      db.first<{ setting_value: string }>(
        "SELECT setting_value FROM site_settings WHERE setting_key = ?",
        [PAGE_COPY_SETTING_KEY]
      )
    );
    if (!row) return {};
    return parsePageCopyJson(row.setting_value);
  } catch {
    return {};
  }
}

export async function savePageCopy(
  db: HybridDb,
  input: unknown
): Promise<PageCopySettings> {
  const sanitized = sanitizePageCopySettings(input);
  const nowIso = db.now();
  await runWithSiteSettingsTable(db, () =>
    db.run(
      `INSERT INTO site_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(setting_key) DO UPDATE SET
         setting_value = excluded.setting_value,
         updated_at = excluded.updated_at`,
      [PAGE_COPY_SETTING_KEY, JSON.stringify(sanitized), nowIso]
    )
  );
  return sanitized;
}

/**
 * Loads public site settings (`socialLinks` + `pageCopy`) in a single DB query.
 */
export async function loadPublicSiteSettings(
  db: HybridDb
): Promise<{ socialLinks: SocialLinksSettings; pageCopy: PageCopySettings }> {
  try {
    const rows = await runWithSiteSettingsTable(db, () =>
      db.all<{ setting_key: string; setting_value: string }>(
        "SELECT setting_key, setting_value FROM site_settings WHERE setting_key IN (?, ?)",
        [SOCIAL_LINKS_SETTING_KEY, PAGE_COPY_SETTING_KEY]
      )
    );
    let socialLinks: SocialLinksSettings = { ...DEFAULT_SOCIAL_LINKS };
    let pageCopy: PageCopySettings = {};
    for (const row of rows) {
      if (row.setting_key === SOCIAL_LINKS_SETTING_KEY) {
        socialLinks = parseSocialLinksJson(row.setting_value);
      } else if (row.setting_key === PAGE_COPY_SETTING_KEY) {
        pageCopy = parsePageCopyJson(row.setting_value);
      }
    }
    return { socialLinks, pageCopy };
  } catch {
    return { socialLinks: { ...DEFAULT_SOCIAL_LINKS }, pageCopy: {} };
  }
}

export async function listArticleTaxonomies(
  db: HybridDb
): Promise<{ categories: string[]; tags: string[] }> {
  const [savedRows, articleRows] = await Promise.all([
    runWithTaxonomiesTable(db, () =>
      db.all<{ kind: "category" | "tag"; name: string }>(
        "SELECT kind, name FROM article_taxonomies ORDER BY name ASC"
      )
    ).catch(() => [] as Array<{ kind: "category" | "tag"; name: string }>),
    db
      .all<{ category: string; tags?: string }>(
        "SELECT category, COALESCE(tags, '[]') AS tags FROM articles"
      )
      .catch(async () =>
        db.all<{ category: string }>("SELECT DISTINCT category FROM articles")
      ),
  ]);

  const catSet = new Map<string, string>();
  const tagSet = new Map<string, string>();

  const addCat = (raw: string) => {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!catSet.has(key)) catSet.set(key, clean);
  };
  const addTag = (raw: string) => {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!tagSet.has(key)) tagSet.set(key, clean);
  };

  for (const row of savedRows) {
    if (row.kind === "category") addCat(row.name);
    else if (row.kind === "tag") addTag(row.name);
  }
  for (const row of articleRows) {
    addCat(row.category ?? "");
    if ("tags" in row) {
      for (const tg of parseArticleTags(row.tags)) {
        addTag(tg);
      }
    }
  }

  return {
    categories: Array.from(catSet.values()).sort((a, b) => a.localeCompare(b)),
    tags: Array.from(tagSet.values()).sort((a, b) => a.localeCompare(b)),
  };
}

export async function upsertArticleTaxonomies(
  db: HybridDb,
  category: string,
  tags: string[]
): Promise<void> {
  const nowIso = db.now();
  const seen = new Set<string>();
  const entries: Array<{ kind: "category" | "tag"; name: string }> = [];
  const pushUnique = (kind: "category" | "tag", raw: string, maxLen: number) => {
    const clean = raw.replace(/\s+/g, " ").trim().slice(0, maxLen);
    if (!clean) return;
    const dedupeKey = `${kind}:${clean.toLowerCase()}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    entries.push({ kind, name: clean });
  };

  pushUnique("category", category, 80);
  for (const tg of parseArticleTags(tags)) {
    pushUnique("tag", tg, 50);
  }
  if (entries.length === 0) return;

  await runWithTaxonomiesTable(db, async () => {
    const placeholders = entries.map(() => "(?, ?, ?)").join(", ");
    const params: string[] = [];
    for (const item of entries) {
      params.push(item.kind, item.name, nowIso);
    }
    await db.run(
      `INSERT INTO article_taxonomies (kind, name, created_at)
       VALUES ${placeholders}
       ON CONFLICT(kind, name) DO NOTHING`,
      params
    );
  });
}

export async function createArticleTaxonomyItem(
  db: HybridDb,
  kind: "category" | "tag",
  name: string
): Promise<string> {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, kind === "category" ? 80 : 50);
  if (!clean) {
    throw new Error("Taxonomy name cannot be empty.");
  }
  const nowIso = db.now();
  await runWithTaxonomiesTable(db, () =>
    db.run(
      `INSERT INTO article_taxonomies (kind, name, created_at)
       VALUES (?, ?, ?)
       ON CONFLICT(kind, name) DO NOTHING`,
      [kind, clean, nowIso]
    )
  );
  return clean;
}

export async function renameArticleTaxonomyItem(
  db: HybridDb,
  kind: "category" | "tag",
  oldName: string,
  newName: string
): Promise<string> {
  const cleanOld = oldName.replace(/\s+/g, " ").trim();
  const cleanNew = newName
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, kind === "category" ? 80 : 50);

  if (!cleanOld || !cleanNew) {
    throw new Error("Taxonomy name cannot be empty.");
  }
  if (cleanOld === cleanNew) {
    return cleanNew;
  }

  const nowIso = db.now();
  await runWithTaxonomiesTable(db, async () => {
    await db.run(
      `DELETE FROM article_taxonomies
       WHERE id IN (
         SELECT id FROM article_taxonomies WHERE kind = ? AND lower(name) = lower(?)
       )`,
      [kind, cleanOld]
    );
    await db.run(
      `INSERT INTO article_taxonomies (kind, name, created_at)
       VALUES (?, ?, ?)
       ON CONFLICT(kind, name) DO NOTHING`,
      [kind, cleanNew, nowIso]
    );
  });

  if (kind === "category") {
    await db.run(
      "UPDATE articles SET category = ?, updated_at = ? WHERE lower(category) = lower(?)",
      [cleanNew, nowIso, cleanOld]
    );
  } else {
    const rows = await db
      .all<{ id: number; tags: string }>(
        "SELECT id, tags FROM articles WHERE tags IS NOT NULL AND tags != '' AND tags != '[]'"
      )
      .catch(() => [] as Array<{ id: number; tags: string }>);
    const oldLower = cleanOld.toLowerCase();
    for (const row of rows) {
      const parsed = parseArticleTags(row.tags);
      if (!parsed.some((tg) => tg.toLowerCase() === oldLower)) continue;
      const nextSerialized = serializeArticleTags(
        parsed.map((tg) => (tg.toLowerCase() === oldLower ? cleanNew : tg))
      );
      await db.run("UPDATE articles SET tags = ?, updated_at = ? WHERE id = ?", [
        nextSerialized,
        nowIso,
        row.id,
      ]);
    }
  }

  return cleanNew;
}

export async function deleteArticleTaxonomyItem(
  db: HybridDb,
  kind: "category" | "tag",
  name: string
): Promise<void> {
  const clean = name.replace(/\s+/g, " ").trim();
  if (!clean) return;
  const targetLower = clean.toLowerCase();

  await runWithTaxonomiesTable(db, () =>
    db.run(
      `DELETE FROM article_taxonomies
       WHERE id IN (
         SELECT id FROM article_taxonomies WHERE kind = ? AND lower(name) = lower(?)
       )`,
      [kind, clean]
    )
  );

  const nowIso = db.now();
  if (kind === "category") {
    const affected = await db
      .all<{ id: number }>(
        "SELECT id FROM articles WHERE lower(category) = lower(?)",
        [clean]
      )
      .catch(() => [] as Array<{ id: number }>);
    if (affected.length > 0) {
      const remainingCats = await runWithTaxonomiesTable(db, () =>
        db.all<{ name: string }>(
          "SELECT name FROM article_taxonomies WHERE kind = 'category' ORDER BY name ASC"
        )
      ).catch(() => [] as Array<{ name: string }>);
      const preferred = remainingCats.find(
        (c) => c.name.toLowerCase() !== targetLower
      )?.name;
      const fallback =
        preferred ||
        (targetLower !== "quranic reflections" ? "Quranic Reflections" : "General");
      await db.run(
        "UPDATE articles SET category = ?, updated_at = ? WHERE lower(category) = lower(?)",
        [fallback, nowIso, clean]
      );
    }
  } else {
    const rows = await db
      .all<{ id: number; tags: string }>(
        "SELECT id, tags FROM articles WHERE tags IS NOT NULL AND tags != '' AND tags != '[]'"
      )
      .catch(() => [] as Array<{ id: number; tags: string }>);
    for (const row of rows) {
      const parsed = parseArticleTags(row.tags);
      if (!parsed.some((tg) => tg.toLowerCase() === targetLower)) continue;
      const nextSerialized = serializeArticleTags(
        parsed.filter((tg) => tg.toLowerCase() !== targetLower)
      );
      await db.run("UPDATE articles SET tags = ?, updated_at = ? WHERE id = ?", [
        nextSerialized,
        nowIso,
        row.id,
      ]);
    }
  }
}
