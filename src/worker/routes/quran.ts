import type { Context } from "hono";
import { Hono } from "hono";
import type { Surah, TranslationSource } from "../../shared/types";
import {
  getPreviewBucketForSurah,
  mergeSurahWithOverlay,
  type StaticAyahPreviewMap,
  type StaticSurahBundle,
} from "../../shared/quran-overlay";
import type { AppEnv } from "../lib/auth";
import { withEdgeCache } from "../lib/cache";
import { getCommunityDb } from "../lib/hybrid-db";
import {
  isMissingTableError,
  loadActiveTranslationSources,
  loadCustomTranslationsByVerseKeys,
  loadOverlayFlagsMap,
  loadQuranStats,
  loadSurahOverlayFromD1,
  loadSurahWithAyahs,
} from "../lib/quran-hydrator";

export const quranRoutes = new Hono<AppEnv>();

const MAX_STATIC_MEMO_BYTES = 600_000;
const staticAssetMemo = new Map<string, { data: unknown; expiresAt: number }>();

async function fetchWorkerAssetJson<T>(
  c: Context<AppEnv>,
  assetPath: string,
  cacheInMemory = false
): Promise<T | null> {
  if (cacheInMemory) {
    const hit = staticAssetMemo.get(assetPath);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.data as T;
    }
  }
  const assets = c.env.ASSETS;
  if (!assets || typeof assets.fetch !== "function") {
    return null;
  }
  try {
    const res = await assets.fetch(new Request(new URL(assetPath, c.req.url)));
    if (!res.ok) return null;
    const text = await res.text();
    const parsed = JSON.parse(text) as T;
    if (cacheInMemory && text.length <= MAX_STATIC_MEMO_BYTES) {
      if (staticAssetMemo.size >= 16) {
        const oldest = staticAssetMemo.keys().next().value;
        if (oldest !== undefined) staticAssetMemo.delete(oldest);
      }
      staticAssetMemo.set(assetPath, { data: parsed, expiresAt: Date.now() + 60 * 60 * 1000 });
    }
    return parsed;
  } catch {
    return null;
  }
}

async function getStaticSurahIndex(
  c: Context<AppEnv>
): Promise<Array<Surah & { loaded_ayahs?: number }> | null> {
  const bundle = await fetchWorkerAssetJson<{
    surahs?: Array<Surah & { loaded_ayahs?: number }>;
  }>(c, "/data/surahs/index.json", true);
  return Array.isArray(bundle?.surahs) ? bundle.surahs : null;
}

function filterSurahsInMemory(
  surahs: Array<Surah & { loaded_ayahs?: number }>,
  q: string,
  place: string
): Array<Surah & { loaded_ayahs?: number }> {
  const qLower = q.toLowerCase();
  const num = Number.parseInt(q, 10);
  const exactNum = Number.isFinite(num) && String(num) === q;
  return surahs.filter((s) => {
    if ((place === "makkah" || place === "madinah") && s.revelation_place !== place) {
      return false;
    }
    if (!qLower) return true;
    if (exactNum && s.surah_number === num) return true;
    return (
      s.name_simple.toLowerCase().includes(qLower) ||
      s.name_english.toLowerCase().includes(qLower) ||
      s.name_bengali.toLowerCase().includes(qLower) ||
      s.name_arabic.includes(q)
    );
  });
}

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

// GET /api/surahs - List all 114 Surahs (uses static index asset when unedited -> 0 D1 reads)
quranRoutes.get("/surahs", (c) =>
  withEdgeCache(c, 3600, async () => {
    const q = (c.req.query("q") ?? "").trim();
    const place = (c.req.query("place") ?? "").trim().toLowerCase();

    const flagsMap = await loadOverlayFlagsMap(c.env.DB);
    const hasMetaEdits =
      flagsMap !== null &&
      Array.from(flagsMap.values()).some((flag) => flag.has_full_edits === 1);

    if (!hasMetaEdits) {
      const staticSurahs = await getStaticSurahIndex(c);
      if (staticSurahs && staticSurahs.length > 0) {
        return c.json({
          surahs: filterSurahsInMemory(staticSurahs, q, place).map((s) => ({
            ...s,
            loaded_ayahs: s.loaded_ayahs ?? s.ayah_count,
          })),
        });
      }
    }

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
      const pattern = `%${q.slice(0, 14)}%`;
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

// GET /api/surahs/overlay-manifest - Tiny list of Surahs that have live D1 custom edits (<= 114 rows, usually ~3)
quranRoutes.get("/surahs/overlay-manifest", (c) =>
  withEdgeCache(c, 3600, async () => {
    const flagsMap = await loadOverlayFlagsMap(c.env.DB);
    if (!flagsMap) {
      return c.json({ flaggedSurahs: [], customSurahs: [], fullEditSurahs: [] });
    }
    const entries = Array.from(flagsMap.values());
    return c.json({
      flaggedSurahs: entries.map((e) => e.surah_number),
      customSurahs: entries.filter((e) => e.has_custom_translations === 1).map((e) => e.surah_number),
      fullEditSurahs: entries.filter((e) => e.has_full_edits === 1).map((e) => e.surah_number),
    });
  })
);

// GET /api/surahs/:number/overlay - Slim custom D1 edits overlay merged onto static CDN Surah JSON
quranRoutes.get("/surahs/:number/overlay", (c) =>
  withEdgeCache(c, 3600, async () => {
    const surahNumber = Number.parseInt(c.req.param("number"), 10);
    if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
      return c.json({ error: "Invalid Surah number. Expected 1 to 114." }, 400);
    }

    const staticSurahs = await getStaticSurahIndex(c);
    const staticSurah = staticSurahs?.find((s) => s.surah_number === surahNumber) ?? null;

    const overlay = await loadSurahOverlayFromD1(c.env.DB, surahNumber, { staticSurah });
    if (!overlay.surah) {
      return c.json({ error: "Surah not found." }, 404);
    }

    return c.json(overlay);
  })
);

// GET /api/surahs/:number - Static CDN bundle + tiny D1 overlay in Worker (fallback to full D1 only without ASSETS)
quranRoutes.get("/surahs/:number", (c) =>
  withEdgeCache(c, 3600, async () => {
    const surahNumber = Number.parseInt(c.req.param("number"), 10);
    if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
      return c.json({ error: "Invalid Surah number. Expected 1 to 114." }, 400);
    }

    const staticBundle = await fetchWorkerAssetJson<StaticSurahBundle>(
      c,
      `/data/surahs/${surahNumber}.json`
    );
    if (staticBundle?.surah && Array.isArray(staticBundle.ayahs)) {
      const overlay = await loadSurahOverlayFromD1(c.env.DB, surahNumber, {
        staticSurah: staticBundle.surah,
      });
      const merged = mergeSurahWithOverlay(staticBundle, overlay);
      return c.json({
        surah: merged.surah,
        ayahs: merged.ayahs,
        translation_sources: merged.translation_sources,
        source: merged.source,
      });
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

// GET /api/search?q=... - Unified indexed search across Surahs (static-first), Ayahs (bounded FTS5 trigram), & Articles
quranRoutes.get("/search", (c) =>
  withEdgeCache(c, 3600, async () => {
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

    // Resolve Surahs from immutable static index (0 D1 reads) unless Admin edited Surah metadata
    const flagsMap = await loadOverlayFlagsMap(c.env.DB);
    const hasMetaEdits =
      flagsMap !== null &&
      Array.from(flagsMap.values()).some((flag) => flag.has_full_edits === 1);
    const staticSurahs = !hasMetaEdits ? await getStaticSurahIndex(c) : null;

    const surahsPromise = staticSurahs
      ? Promise.resolve({
          results: filterSurahsInMemory(staticSurahs, q, "").slice(0, 12),
        })
      : c.env.DB.prepare(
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
          .all<Surah>();

    // Bound FTS5 trigram scanning in subquery BEFORE joining ayahs/surahs so common terms don't sort thousands of rows
    const canSearchAyahsFts = ftsPhrase.length >= 3;
    const ayahsPromise = !canSearchAyahsFts
      ? Promise.resolve({ results: [] as unknown[] })
      : c.env.DB.prepare(
          `SELECT a.*, s.name_simple AS surah_name_simple, s.name_bengali AS surah_name_bengali, s.name_arabic AS surah_name_arabic
           FROM (
             SELECT ayah_id FROM ayah_search_fts WHERE ayah_search_fts MATCH ? LIMIT 45
           ) f
           JOIN ayahs a ON a.id = f.ayah_id
           JOIN surahs s ON s.surah_number = a.surah_number
           ORDER BY CASE WHEN a.verse_key = ? THEN 0 ELSE 1 END, a.surah_number ASC, a.ayah_number ASC
           LIMIT 30`
        )
          .bind(`"${ftsPhrase}"`, q)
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
               ORDER BY CASE WHEN a.verse_key = ? THEN 0 ELSE 1 END, a.surah_number ASC, a.ayah_number ASC
               LIMIT 30`
            )
              .bind(q, pattern, pattern, pattern, pattern, pattern, q)
              .all();
          });

    const communityDb = getCommunityDb(c);
    const [surahsRes, ayahsRes, articleResults] = await Promise.all([
      surahsPromise,
      ayahsPromise,
      communityDb.all(
        `SELECT id, slug, title, title_bn, excerpt, category, COALESCE(tags, '[]') AS tags, published_at
         FROM articles
         WHERE is_published = 1
           AND (title ${communityDb.ilike} ? OR title_bn ${communityDb.ilike} ? OR excerpt ${communityDb.ilike} ? OR content ${communityDb.ilike} ? OR category ${communityDb.ilike} ? OR COALESCE(tags, '[]') ${communityDb.ilike} ?)
         ORDER BY published_at DESC
         LIMIT 10`,
        [pattern, pattern, pattern, pattern, pattern, pattern]
      ),
    ]);

    return c.json({
      surahs: surahsRes.results,
      ayahs: ayahsRes.results,
      articles: articleResults,
    });
  })
);

// GET /api/ayahs/by-keys?keys=1:1,1:4 - Static preview shards first + custom D1 overlay (<= 25 keys)
quranRoutes.get("/ayahs/by-keys", (c) =>
  withEdgeCache(c, 3600, async () => {
    const rawKeys = (c.req.query("keys") ?? "")
      .split(",")
      .map((k) => k.trim())
      .filter((k) => /^\d{1,3}:\d{1,3}$/.test(k));

    const uniqueKeys = Array.from(new Set(rawKeys)).slice(0, 25);
    if (uniqueKeys.length === 0) {
      return c.json({ ayahs: [] });
    }

    const flagsMap = await loadOverlayFlagsMap(c.env.DB);
    const keyMeta = uniqueKeys.map((verseKey) => {
      const [sStr, aStr] = verseKey.split(":");
      return {
        verseKey,
        surahNumber: Number.parseInt(sStr, 10),
        ayahNumber: Number.parseInt(aStr, 10),
      };
    });
    const anyFullEditSurah =
      flagsMap !== null &&
      keyMeta.some((m) => flagsMap.get(m.surahNumber)?.has_full_edits === 1);

    if (!anyFullEditSurah && c.env.ASSETS) {
      const bucketIds = Array.from(
        new Set(keyMeta.map((m) => getPreviewBucketForSurah(m.surahNumber)))
      );
      const shardResults = await Promise.all(
        bucketIds.map((bId) =>
          fetchWorkerAssetJson<StaticAyahPreviewMap>(c, `/data/previews/${bId}.json`, true)
        )
      );
      if (shardResults.every((s) => s !== null)) {
        const mergedPreviews: StaticAyahPreviewMap = Object.assign({}, ...shardResults);
        const flaggedKeys =
          flagsMap === null
            ? uniqueKeys
            : keyMeta
                .filter((m) => flagsMap.get(m.surahNumber)?.has_custom_translations === 1)
                .map((m) => m.verseKey);

        const customRows =
          flaggedKeys.length > 0
            ? await loadCustomTranslationsByVerseKeys(c.env.DB, flaggedKeys)
            : [];
        const customByKey = new Map<string, { amilus_bn?: string; amilus_en?: string }>();
        for (const row of customRows) {
          const entry = customByKey.get(row.verse_key) ?? {};
          if (row.source_slug === "amilus_bn") entry.amilus_bn = row.translation_text;
          if (row.source_slug === "amilus_en") entry.amilus_en = row.translation_text;
          customByKey.set(row.verse_key, entry);
        }

        const ayahs = keyMeta
          .map((m) => {
            const p = mergedPreviews[m.verseKey];
            if (!p) return null;
            const liveCustom = customByKey.get(m.verseKey);
            return {
              verse_key: m.verseKey,
              surah_number: m.surahNumber,
              ayah_number: m.ayahNumber,
              arabic_text: p.a,
              translation_bn: p.b,
              translation_en: p.e,
              amilus_bn: liveCustom?.amilus_bn ?? p.cb ?? "",
              amilus_en: liveCustom?.amilus_en ?? p.ce ?? "",
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null)
          .sort((x, y) => x.surah_number - y.surah_number || x.ayah_number - y.ayah_number);

        return c.json({ ayahs });
      }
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
      loadCustomTranslationsByVerseKeys(c.env.DB, uniqueKeys),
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
