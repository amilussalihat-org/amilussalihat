import { Hono } from "hono";
import type { Surah, TranslationSource } from "../../shared/types";
import type { AppEnv } from "../lib/auth";
import { withEdgeCache } from "../lib/cache";
import {
  isMissingTableError,
  loadActiveTranslationSources,
  loadSurahWithAyahs,
} from "../lib/quran-hydrator";

export const quranRoutes = new Hono<AppEnv>();

// GET /api/translations - List active Bengali & English Quran translation sources stored in D1
quranRoutes.get("/translations", (c) =>
  withEdgeCache(c, 3600, async () => {
    const [sources, counts] = await Promise.all([
      loadActiveTranslationSources(c.env.DB),
      c.env.DB.prepare(
        `SELECT source_slug, COUNT(*) AS ayah_count
         FROM ayah_translations
         GROUP BY source_slug`
      )
        .all<{ source_slug: string; ayah_count: number }>()
        .then((r) => r.results)
        .catch((err) => {
          if (isMissingTableError(err))
            return [] as Array<{ source_slug: string; ayah_count: number }>;
          throw err;
        }),
    ]);

    const countBySlug = new Map(counts.map((r) => [r.source_slug, r.ayah_count]));
    const translationSources: Array<TranslationSource & { ayah_count: number }> = sources.map(
      (s) => ({
        ...s,
        ayah_count: countBySlug.get(s.slug) ?? 0,
      })
    );

    return c.json({ translations: translationSources });
  })
);

// GET /api/surahs - List all 114 Surahs with optional search/filter and loaded ayah counts
quranRoutes.get("/surahs", (c) =>
  withEdgeCache(c, 3600, async () => {
    const q = (c.req.query("q") ?? "").trim();
    const place = (c.req.query("place") ?? "").trim().toLowerCase();

    let sql = `
      SELECT s.*, COALESCE(a.loaded_count, 0) AS loaded_ayahs
      FROM surahs s
      LEFT JOIN (
        SELECT surah_number, COUNT(*) AS loaded_count
        FROM ayahs
        GROUP BY surah_number
      ) a ON a.surah_number = s.surah_number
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

// GET /api/search?q=... - Unified search across Surahs, Ayahs, all DB translations, WBW & Articles
quranRoutes.get("/search", (c) =>
  withEdgeCache(c, 600, async () => {
    const q = (c.req.query("q") ?? "").trim();
    if (!q || (q.length < 2 && !/^\d+$/.test(q))) {
      return c.json({ surahs: [], ayahs: [], articles: [] });
    }

    // Fast indexed lookup for exact verse key queries (e.g. 2:255) avoids 130k+ row scan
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

    const pattern = `%${q}%`;
    const num = Number.parseInt(q, 10);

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

      c.env.DB.prepare(
        `SELECT a.*, s.name_simple AS surah_name_simple, s.name_bengali AS surah_name_bengali, s.name_arabic AS surah_name_arabic
         FROM ayahs a
         JOIN surahs s ON s.surah_number = a.surah_number
         WHERE a.verse_key = ?
            OR a.arabic_text LIKE ?
            OR a.transliteration LIKE ?
            OR a.transliteration_bn LIKE ?
            OR a.translation_bn LIKE ?
            OR a.translation_en LIKE ?
            OR EXISTS (
              SELECT 1 FROM ayah_translations at2
              WHERE at2.ayah_id = a.id
                AND at2.translation_text LIKE ?
            )
            OR EXISTS (
              SELECT 1 FROM ayah_words w
              WHERE w.ayah_id = a.id
                AND (w.meaning_bn LIKE ? OR w.meaning_en LIKE ? OR w.arabic_word LIKE ?)
            )
         ORDER BY CASE WHEN a.verse_key = ? THEN 0 ELSE 1 END, a.surah_number ASC, a.ayah_number ASC
         LIMIT 30`
      )
        .bind(q, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, q)
        .all()
        .catch(async (err) => {
          if (!isMissingTableError(err)) throw err;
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
                OR EXISTS (
                  SELECT 1 FROM ayah_words w
                  WHERE w.ayah_id = a.id
                    AND (w.meaning_bn LIKE ? OR w.meaning_en LIKE ? OR w.arabic_word LIKE ?)
                )
             ORDER BY CASE WHEN a.verse_key = ? THEN 0 ELSE 1 END, a.surah_number ASC, a.ayah_number ASC
             LIMIT 30`
          )
            .bind(q, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, q)
            .all();
        }),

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
