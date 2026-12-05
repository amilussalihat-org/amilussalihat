import { Hono } from "hono";
import type { Surah, TranslationSource } from "../../shared/types";
import type { AppEnv } from "../lib/auth";
import { withEdgeCache } from "../lib/cache";
import {
  isMissingTableError,
  loadActiveTranslationSources,
  loadQuranStats,
  loadSurahOverlayFromD1,
  loadSurahWithAyahs,
} from "../lib/quran-hydrator";

export const quranRoutes = new Hono<AppEnv>();

// GET /api/translations - List active Bengali & English Quran translation sources without full-table counts
quranRoutes.get("/translations", (c) =>
  withEdgeCache(c, 3600, async () => {
    const [sources, stats] = await Promise.all([
      loadActiveTranslationSources(c.env.DB),
      loadQuranStats(c.env.DB),
    ]);

    const translationSources: Array<TranslationSource & { ayah_count: number }> = sources.map(
      (s) => ({
        ...s,
        ayah_count: stats.total_ayahs || 6236,
      })
    );

    return c.json({ translations: translationSources });
  })
);

// GET /api/surahs - List all 114 Surahs (uses simple single-table scan without 114 EXISTS subqueries)
quranRoutes.get("/surahs", (c) =>
  withEdgeCache(c, 3600, async () => {
    const q = (c.req.query("q") ?? "").trim();
    const place = (c.req.query("place") ?? "").trim().toLowerCase();

    let sql = `
      SELECT s.*, s.ayah_count AS loaded_ayahs
      FROM surahs s
      WHERE 1=1
    `;
    const params: Array<string | number> = [];

    if (place === "makkah" || place === "madinah") {
      sql += " AND s.revelation_place = ?";
      params.push(place);
    }

    if (q) {
      const num = Number.parseInt(q, 10);
      const pattern = `%${q}%`;
      if (Number.isFinite(num) && String(num) === q) {
        sql += " AND (s.surah_number = ? OR s.name_simple LIKE ? OR s.name_bengali LIKE ?)";
        params.push(num, pattern, pattern);
      } else {
        sql += ` AND (
          s.name_simple LIKE ?
          OR s.name_english LIKE ?
          OR s.name_bengali LIKE ?
          OR s.name_arabic LIKE ?
        )`;
        params.push(pattern, pattern, pattern, pattern);
      }
    }

    sql += " ORDER BY s.surah_number ASC";

    const { results } = await c.env.DB.prepare(sql)
      .bind(...params)
      .all<Surah & { loaded_ayahs: number }>();

    return c.json({ surahs: results });
  })
);

// GET /api/surahs/:number/overlay - Slim custom D1 edits overlay merged onto static CDN Surah JSON
quranRoutes.get("/surahs/:number/overlay", (c) =>
  withEdgeCache(c, 3600, async () => {
    const surahNumber = Number.parseInt(c.req.param("number"), 10);
    if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
      return c.json({ error: "Invalid Surah number. Expected 1 to 114." }, 400);
    }

    const overlay = await loadSurahOverlayFromD1(c.env.DB, surahNumber);
    if (!overlay.surah) {
      return c.json({ error: "Surah not found." }, 404);
    }

    return c.json(overlay);
  })
);

// GET /api/surahs/:number - Fetch Surah + Ayahs + Multi-Translations + WBW strictly from D1
quranRoutes.get("/surahs/:number", (c) =>
  withEdgeCache(c, 3600, async () => {
    const surahNumber = Number.parseInt(c.req.param("number"), 10);
    if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
      return c.json({ error: "Invalid Surah number. Expected 1 to 114." }, 400);
    }

    const { surah, ayahs, translation_sources } = await loadSurahWithAyahs(
      c.env.DB,
      surahNumber
    );
    if (!surah) {
      return c.json({ error: "Surah not found." }, 404);
    }

    return c.json({
      surah,
      ayahs,
      translation_sources,
      source: "d1",
    });
  })
);

// GET /api/search?q=... - Unified indexed search across Surahs, Ayahs (FTS5 trigram), & Articles
quranRoutes.get("/search", (c) =>
  withEdgeCache(c, 600, async () => {
    const q = (c.req.query("q") ?? "").trim();
    if (!q || (q.length < 2 && !/^\d+$/.test(q))) {
      return c.json({ surahs: [], ayahs: [], articles: [] });
    }

    // Fast indexed lookup for exact verse key queries (e.g. 2:255) avoids full-table scans
    if (/^\d{1,3}:\d{1,3}$/.test(q)) {
      const exactAyahs = await c.env.DB.prepare(
        `SELECT a.*, s.name_simple AS surah_name_simple, s.name_bengali AS surah_name_bengali, s.name_arabic AS surah_name_arabic
         FROM ayahs a
         JOIN surahs s ON s.surah_number = a.surah_number
         WHERE a.verse_key = ?
         LIMIT 5`
      )
        .bind(q)
        .all();
      return c.json({
        surahs: [],
        ayahs: exactAyahs.results,
        articles: [],
      });
    }

    const normalizedInput = q.replace(/[%_]/g, " ").replace(/\s+/g, " ").trim();
    // D1 SQLite raises "LIKE or GLOB pattern too complex" when multi-byte UTF-8 LIKE patterns exceed ~50 bytes
    const safeLikeToken = (normalizedInput || q).slice(0, 14).trim();
    const pattern = `%${safeLikeToken}%`;
    const ftsPhrase = normalizedInput.replace(/"/g, "").trim();
    const num = Number.parseInt(q, 10);

    // For short 1-2 character inputs, only scan compact surahs (114 rows) and articles (<50 rows)
    // to prevent trigram misses or expensive scans while a visitor is still typing.
    const canSearchAyahsFts = ftsPhrase.length >= 3;

    const ayahsPromise = !canSearchAyahsFts
      ? Promise.resolve({ results: [] as unknown[] })
      : c.env.DB.prepare(
          `SELECT a.*, s.name_simple AS surah_name_simple, s.name_bengali AS surah_name_bengali, s.name_arabic AS surah_name_arabic
           FROM ayah_search_fts f
           JOIN ayahs a ON a.id = f.ayah_id
           JOIN surahs s ON s.surah_number = a.surah_number
           WHERE ayah_search_fts MATCH ?
           ORDER BY CASE WHEN a.verse_key = ? THEN 0 ELSE 1 END, a.surah_number ASC, a.ayah_number ASC
           LIMIT 30`
        )
          .bind(`"${ftsPhrase}"`, q)
          .all()
          .catch(async (err) => {
            if (!isMissingTableError(err)) throw err;
            // Fallback only if FTS5 migration has not been applied yet (searches compact ayahs table)
            return c.env.DB.prepare(
              `SELECT a.*, s.name_simple AS surah_name_simple, s.name_bengali AS surah_name_bengali, s.name_arabic AS surah_name_arabic
               FROM ayahs a
               JOIN surahs s ON s.surah_number = a.surah_number
               WHERE a.verse_key = ?
                  OR a.arabic_text LIKE ?
                  OR a.transliteration LIKE ?
                  OR a.transliteration_bn LIKE ?
                  OR a.translation_bn LIKE ?
                  OR a.translation_en LIKE ?
               ORDER BY CASE WHEN a.verse_key = ? THEN 0 ELSE 1 END, a.surah_number ASC, a.ayah_number ASC
               LIMIT 30`
            )
              .bind(q, pattern, pattern, pattern, pattern, pattern, q)
              .all();
          });

    const [surahsRes, ayahsRes, articlesRes] = await Promise.all([
      c.env.DB.prepare(
        `SELECT * FROM surahs
         WHERE surah_number = ?
            OR name_simple LIKE ?
            OR name_english LIKE ?
            OR name_bengali LIKE ?
            OR name_arabic LIKE ?
         ORDER BY surah_number ASC
         LIMIT 12`
      )
        .bind(Number.isFinite(num) ? num : -1, pattern, pattern, pattern, pattern)
        .all<Surah>(),

      ayahsPromise,

      c.env.DB.prepare(
        `SELECT id, slug, title, title_bn, excerpt, category, published_at
         FROM articles
         WHERE is_published = 1
           AND (title LIKE ? OR title_bn LIKE ? OR excerpt LIKE ? OR content LIKE ? OR category LIKE ?)
         ORDER BY published_at DESC
         LIMIT 10`
      )
        .bind(pattern, pattern, pattern, pattern, pattern)
        .all(),
    ]);

    return c.json({
      surahs: surahsRes.results,
      ayahs: ayahsRes.results,
      articles: articlesRes.results,
    });
  })
);

// GET /api/ayahs/by-keys?keys=1:1,1:4 - Compact batched lookup (max 25 indexed rows) for concordance view
quranRoutes.get("/ayahs/by-keys", (c) =>
  withEdgeCache(c, 600, async () => {
    const rawKeys = (c.req.query("keys") ?? "")
      .split(",")
      .map((k) => k.trim())
      .filter((k) => /^\d{1,3}:\d{1,3}$/.test(k));

    const uniqueKeys = Array.from(new Set(rawKeys)).slice(0, 25);
    if (uniqueKeys.length === 0) {
      return c.json({ ayahs: [] });
    }

    const placeholders = uniqueKeys.map(() => "?").join(", ");
    const [ayahRows, customRows] = await Promise.all([
      c.env.DB.prepare(
        `SELECT verse_key, surah_number, ayah_number, arabic_text, translation_bn, translation_en
         FROM ayahs
         WHERE verse_key IN (${placeholders})
         ORDER BY surah_number ASC, ayah_number ASC`
      )
        .bind(...uniqueKeys)
        .all<{
          verse_key: string;
          surah_number: number;
          ayah_number: number;
          arabic_text: string;
          translation_bn: string;
          translation_en: string;
        }>(),
      c.env.DB.prepare(
        `SELECT verse_key, source_slug, translation_text
         FROM ayah_translations
         WHERE verse_key IN (${placeholders})
           AND source_slug IN ('amilus_bn', 'amilus_en')
           AND TRIM(translation_text) <> ''`
      )
        .bind(...uniqueKeys)
        .all<{ verse_key: string; source_slug: string; translation_text: string }>()
        .then((r) => r.results)
        .catch((err) => {
          if (isMissingTableError(err)) {
            return [] as Array<{ verse_key: string; source_slug: string; translation_text: string }>;
          }
          throw err;
        }),
    ]);

    const customByKey = new Map<string, { amilus_bn?: string; amilus_en?: string }>();
    for (const row of customRows) {
      const entry = customByKey.get(row.verse_key) ?? {};
      if (row.source_slug === "amilus_bn") entry.amilus_bn = row.translation_text;
      if (row.source_slug === "amilus_en") entry.amilus_en = row.translation_text;
      customByKey.set(row.verse_key, entry);
    }

    const ayahs = ayahRows.results.map((row) => {
      const custom = customByKey.get(row.verse_key);
      return {
        ...row,
        amilus_bn: custom?.amilus_bn ?? "",
        amilus_en: custom?.amilus_en ?? "",
      };
    });

    return c.json({ ayahs });
  })
);
