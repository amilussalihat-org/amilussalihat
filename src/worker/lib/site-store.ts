import {
  ADMIN_OFFICIAL_CATEGORY,
  DEFAULT_SOCIAL_LINKS,
  SOCIAL_LINKS_SETTING_KEY,
  type SocialLinksSettings,
  isReservedAdminCategory,
  normalizeCategoryName,
  parseArticleCategories,
  parseArticleTags,
  parseSocialLinksJson,
  sanitizeSocialLinks,
  serializeArticleCategories,
  serializeArticleTags,
} from "../../shared/site-settings";
import {
  PAGE_COPY_SETTING_KEY,
  type PageCopySettings,
  parsePageCopyJson,
  sanitizePageCopySettings,
} from "../../shared/page-copy";
import type { CustomPageNavItem } from "../../shared/types";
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

export async function runWithArticleCategoriesSchema<T>(
  db: HybridDb,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isMissingColumnOrTableError(err)) throw err;
    try {
      await db.run(
        db.isPostgres
          ? "ALTER TABLE articles ADD COLUMN IF NOT EXISTS categories TEXT NOT NULL DEFAULT '[]'"
          : "ALTER TABLE articles ADD COLUMN categories TEXT NOT NULL DEFAULT '[]'"
      );
    } catch {
      // Ignore duplicate column error if another worker added it concurrently
    }
    await runWithTaxonomiesTable(db, () =>
      db.run(
        `INSERT INTO article_taxonomies (kind, name, created_at)
         VALUES ('category', ?, ?)
         ON CONFLICT(kind, name) DO NOTHING`,
        [ADMIN_OFFICIAL_CATEGORY, db.now()]
      )
    ).catch(() => {});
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
 * Ensures the `custom_pages` table exists on both SQLite D1 and Supabase Postgres.
 */
export async function runWithCustomPagesTable<T>(
  db: HybridDb,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isMissingColumnOrTableError(err)) throw err;
    await db.run(
      `CREATE TABLE IF NOT EXISTS custom_pages (
         id ${db.isPostgres ? "BIGSERIAL PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT"},
         slug TEXT NOT NULL UNIQUE,
         title_bn TEXT NOT NULL,
         title_en TEXT NOT NULL DEFAULT '',
         content_bn TEXT NOT NULL DEFAULT '',
         content_en TEXT NOT NULL DEFAULT '',
         meta_description_bn TEXT NOT NULL DEFAULT '',
         meta_description_en TEXT NOT NULL DEFAULT '',
         is_published INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
         show_in_header INTEGER NOT NULL DEFAULT 0 CHECK (show_in_header IN (0, 1)),
         show_in_footer INTEGER NOT NULL DEFAULT 1 CHECK (show_in_footer IN (0, 1)),
         sort_order INTEGER NOT NULL DEFAULT 50,
         author_member_id ${db.isPostgres ? "BIGINT" : "INTEGER"} DEFAULT NULL,
         created_at TEXT NOT NULL DEFAULT '',
         updated_at TEXT NOT NULL DEFAULT ''
       )`
    );
    await db
      .run(
        "CREATE INDEX IF NOT EXISTS idx_custom_pages_published_nav ON custom_pages(is_published, show_in_header, show_in_footer, sort_order ASC, id ASC)"
      )
      .catch(() => {});
    return await fn();
  }
}

export async function loadPublicNavPages(db: HybridDb): Promise<CustomPageNavItem[]> {
  try {
    return await runWithCustomPagesTable(db, () =>
      db.all<CustomPageNavItem>(
        `SELECT id, slug, title_bn, title_en, show_in_header, show_in_footer, sort_order
         FROM custom_pages
         WHERE is_published = 1 AND (show_in_header = 1 OR show_in_footer = 1)
         ORDER BY sort_order ASC, id ASC
         LIMIT 40`
      )
    );
  } catch {
    return [];
  }
}

/**
 * Loads public site settings (`socialLinks` + `pageCopy` + `navPages`) in a batched lookup.
 */
export async function loadPublicSiteSettings(
  db: HybridDb
): Promise<{
  socialLinks: SocialLinksSettings;
  pageCopy: PageCopySettings;
  navPages: CustomPageNavItem[];
}> {
  const [rowsResult, navPages] = await Promise.all([
    runWithSiteSettingsTable(db, () =>
      db.all<{ setting_key: string; setting_value: string }>(
        "SELECT setting_key, setting_value FROM site_settings WHERE setting_key IN (?, ?)",
        [SOCIAL_LINKS_SETTING_KEY, PAGE_COPY_SETTING_KEY]
      )
    ).catch(() => [] as Array<{ setting_key: string; setting_value: string }>),
    loadPublicNavPages(db),
  ]);

  let socialLinks: SocialLinksSettings = { ...DEFAULT_SOCIAL_LINKS };
  let pageCopy: PageCopySettings = {};
  for (const row of rowsResult) {
    if (row.setting_key === SOCIAL_LINKS_SETTING_KEY) {
      socialLinks = parseSocialLinksJson(row.setting_value);
    } else if (row.setting_key === PAGE_COPY_SETTING_KEY) {
      pageCopy = parsePageCopyJson(row.setting_value);
    }
  }
  return { socialLinks, pageCopy, navPages };
}

export async function listArticleTaxonomies(
  db: HybridDb,
  opts?: { includeReservedAdmin?: boolean }
): Promise<{ categories: string[]; tags: string[] }> {
  await ensureLegacyAuthorCategoriesCleaned(db);
  const includeReservedAdmin = opts?.includeReservedAdmin !== false;
  const [savedRows, articleRows] = await Promise.all([
    runWithTaxonomiesTable(db, () =>
      db.all<{ kind: "category" | "tag"; name: string }>(
        "SELECT kind, name FROM article_taxonomies ORDER BY name ASC"
      )
    ).catch(() => [] as Array<{ kind: "category" | "tag"; name: string }>),
    runWithArticleCategoriesSchema(db, () =>
      db.all<{ category: string; categories?: string; tags?: string }>(
        "SELECT category, COALESCE(categories, '[]') AS categories, COALESCE(tags, '[]') AS tags FROM articles"
      )
    ).catch(async () =>
      db
        .all<{ category: string; tags?: string }>(
          "SELECT category, COALESCE(tags, '[]') AS tags FROM articles"
        )
        .catch(async () =>
          db.all<{ category: string }>("SELECT DISTINCT category FROM articles")
        )
    ),
  ]);

  const catSet = new Map<string, string>();
  const tagSet = new Map<string, string>();

  const addCat = (raw: string) => {
    const clean = normalizeCategoryName(raw);
    if (!clean) return;
    if (!includeReservedAdmin && isReservedAdminCategory(clean)) return;
    const key = clean.toLowerCase();
    if (!catSet.has(key)) catSet.set(key, clean);
  };
  const addTag = (raw: string) => {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!tagSet.has(key)) tagSet.set(key, clean);
  };

  if (includeReservedAdmin) {
    addCat(ADMIN_OFFICIAL_CATEGORY);
  }
  for (const row of savedRows) {
    if (row.kind === "category") addCat(row.name);
    else if (row.kind === "tag") addTag(row.name);
  }
  for (const row of articleRows) {
    for (const cat of parseArticleCategories(
      "categories" in row ? row.categories : [],
      row.category
    )) {
      addCat(cat);
    }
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
  categoryOrCategories: string | string[],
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

  for (const cat of parseArticleCategories(categoryOrCategories)) {
    pushUnique("category", cat, 80);
  }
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
  if (kind === "category" && (isReservedAdminCategory(cleanOld) || isReservedAdminCategory(cleanNew))) {
    throw new Error(`"${ADMIN_OFFICIAL_CATEGORY}" মূল অ্যাডমিন ক্যাটাগরি পরিবর্তন করা যাবে না।`);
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
    const oldLower = cleanOld.toLowerCase();
    const rows = await runWithArticleCategoriesSchema(db, () =>
      db.all<{ id: number; category: string; categories: string }>(
        "SELECT id, category, COALESCE(categories, '[]') AS categories FROM articles"
      )
    );
    for (const row of rows) {
      const currentCats = parseArticleCategories(row.categories, row.category);
      const matchesOld =
        row.category.trim().toLowerCase() === oldLower ||
        currentCats.some((c) => c.toLowerCase() === oldLower);
      if (!matchesOld) continue;
      const nextCats = parseArticleCategories(
        currentCats.map((c) => (c.toLowerCase() === oldLower ? cleanNew : c))
      );
      const nextPrimary =
        row.category.trim().toLowerCase() === oldLower
          ? cleanNew
          : row.category.trim() || nextCats[0] || cleanNew;
      await db.run(
        "UPDATE articles SET category = ?, categories = ?, updated_at = ? WHERE id = ?",
        [nextPrimary, serializeArticleCategories(nextCats, nextPrimary), nowIso, row.id]
      );
    }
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
  if (kind === "category" && isReservedAdminCategory(clean)) {
    throw new Error(`"${ADMIN_OFFICIAL_CATEGORY}" মূল অ্যাডমিন ক্যাটাগরি মুছে ফেলা যাবে না।`);
  }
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
    const rows = await runWithArticleCategoriesSchema(db, () =>
      db.all<{ id: number; category: string; categories: string }>(
        "SELECT id, category, COALESCE(categories, '[]') AS categories FROM articles"
      )
    );
    const affected = rows.filter((row) => {
      const cats = parseArticleCategories(row.categories, row.category);
      return (
        row.category.trim().toLowerCase() === targetLower ||
        cats.some((c) => c.toLowerCase() === targetLower)
      );
    });
    if (affected.length > 0) {
      const remainingCats = await runWithTaxonomiesTable(db, () =>
        db.all<{ name: string }>(
          "SELECT name FROM article_taxonomies WHERE kind = 'category' ORDER BY name ASC"
        )
      ).catch(() => [] as Array<{ name: string }>);
      const preferred = remainingCats.find(
        (c) => c.name.toLowerCase() !== targetLower
      )?.name;
      const defaultFallback =
        preferred ||
        (targetLower !== "quranic reflections" ? "Quranic Reflections" : ADMIN_OFFICIAL_CATEGORY);

      for (const row of affected) {
        const remainingForArticle = parseArticleCategories(row.categories, row.category).filter(
          (c) => c.toLowerCase() !== targetLower
        );
        const nextPrimary =
          row.category.trim().toLowerCase() === targetLower
            ? remainingForArticle[0] || defaultFallback
            : row.category.trim() || remainingForArticle[0] || defaultFallback;
        const nextCategories =
          remainingForArticle.length > 0 ? remainingForArticle : [nextPrimary];
        await db.run(
          "UPDATE articles SET category = ?, categories = ?, updated_at = ? WHERE id = ?",
          [nextPrimary, serializeArticleCategories(nextCategories, nextPrimary), nowIso, row.id]
        );
      }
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

const AUTHOR_CATEGORIES_CLEANUP_KEY = "author_categories_cleaned_v1";
let legacyAuthorCategoriesCleanedInIsolate = false;

/**
 * One-time idempotent cleanup removing legacy auto-created Author-name
 * categories (while preserving Admin's Amilus Salihat category and manual topics).
 */
export async function ensureLegacyAuthorCategoriesCleaned(db: HybridDb): Promise<void> {
  if (legacyAuthorCategoriesCleanedInIsolate) return;
  try {
    const marker = await runWithSiteSettingsTable(db, () =>
      db.first<{ setting_value: string }>(
        "SELECT setting_value FROM site_settings WHERE setting_key = ? LIMIT 1",
        [AUTHOR_CATEGORIES_CLEANUP_KEY]
      )
    ).catch(() => null);
    if (marker?.setting_value === "1") {
      legacyAuthorCategoriesCleanedInIsolate = true;
      return;
    }

    const authorRows = await db
      .all<{ full_name: string }>(
        "SELECT full_name FROM members WHERE role = 'author' AND trim(full_name) != ''"
      )
      .catch(() => null);
    if (!authorRows) return;

    for (const row of authorRows) {
      const cleanName = normalizeCategoryName(row.full_name);
      if (!cleanName || isReservedAdminCategory(cleanName)) continue;
      if (/^(?:আমিলুস সালিহাত|amilus salihat)$/i.test(cleanName)) continue;
      await deleteArticleTaxonomyItem(db, "category", cleanName).catch(() => {});
    }

    const nowIso = db.now();
    await runWithSiteSettingsTable(db, () =>
      db.run(
        `INSERT INTO site_settings (setting_key, setting_value, updated_at)
         VALUES (?, '1', ?)
         ON CONFLICT(setting_key) DO UPDATE SET
           setting_value = excluded.setting_value,
           updated_at = excluded.updated_at`,
        [AUTHOR_CATEGORIES_CLEANUP_KEY, nowIso]
      )
    );

    legacyAuthorCategoriesCleanedInIsolate = true;
  } catch {
    // Non-fatal if DB schema not yet ready or daily write quota reached
  }
}
