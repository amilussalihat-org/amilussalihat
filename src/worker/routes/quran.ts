import type { Context } from "hono";
import { Hono } from "hono";
import type { Surah, TranslationSource } from "../../shared/types";
import {
  containsArabicScript,
  matchesSurahSearch,
  matchesTextOrNormalizedArabic,
  normalizeArabicPhrase,
} from "../../shared/arabic-normalize";
import {
  expandSearchTokenVariants,
  foldLatinSearchDiacritics,
  normalizeBengaliAndUnicodeSearch,
  parseQuranVerseKeyQuery,
  parseSurahNumberQuery,
  tokenizeNonArabicAyahQuery,
} from "../../shared/quran-search";
import { bengaliDigitsToAscii } from "../../shared/transliteration";
import {
  getPreviewBucketForSurah,
  mergeSurahWithOverlay,
  type StaticAyahPreviewMap,
  type StaticSurahBundle,
} from "../../shared/quran-overlay";
import type { AppEnv } from "../lib/auth";
import { withEdgeCache } from "../lib/cache";
import { isD1QuotaError } from "../lib/comments";
import { getCommunityDb } from "../lib/hybrid-db";
import { runWithArticleCategoriesSchema } from "../lib/site-store";
import {
  isMissingTableError,
  loadSurahWithAyahs,
} from "../lib/quran-hydrator";
import {
  fetchWorkerAssetJson,
  getStaticSurahIndex,
  hybridLoadCustomTranslationsByVerseKeys,
  hybridLoadEditedAyahsByVerseKeys,
  hybridLoadEditedSurahMetaMap,
  hybridLoadOverlayFlagsMap,
  hybridLoadQuranStats,
  hybridLoadSurahOverlay,
  hybridLoadTranslationSources,
  hybridSearchAyahs,
} from "../lib/quran-overlay-hybrid";

export const quranRoutes = new Hono<AppEnv>();

async function resolveStaticSurahListWithEdits(
  c: Context<AppEnv>
): Promise<Array<Surah & { loaded_ayahs?: number }> | null> {
  const flagsMap = await hybridLoadOverlayFlagsMap(c);
  const hasMetaEdits =
    flagsMap !== null &&
    Array.from(flagsMap.values()).some((flag) => flag.has_full_edits === 1);

  if (!hasMetaEdits) {
    return getStaticSurahIndex(c);
  }

  const [staticSurahs, editedMap] = await Promise.all([
    getStaticSurahIndex(c),
    hybridLoadEditedSurahMetaMap(c),
  ]);
  if (!staticSurahs || staticSurahs.length === 0 || editedMap === null) {
    return null;
  }
  return staticSurahs.map((s) => editedMap.get(s.surah_number) ?? s);
}

function filterSurahsInMemory(
  surahs: Array<Surah & { loaded_ayahs?: number }>,
  q: string,
  place: string
): Array<Surah & { loaded_ayahs?: number }> {
  const trimmed = q.trim();
  return surahs.filter((s) => {
    if ((place === "makkah" || place === "madinah") && s.revelation_place !== place) {
      return false;
    }
    return matchesSurahSearch(s, trimmed);
  });
}

// GET /api/translations - List active Bengali & English Quran translation sources without full-table counts
quranRoutes.get("/translations", (c) =>
  withEdgeCache(c, 3600, async () => {
    try {
      const [sources, stats] = await Promise.all([
        hybridLoadTranslationSources(c),
        hybridLoadQuranStats(c),
      ]);

      const translationSources: Array<TranslationSource & { ayah_count: number }> = sources.map(
        (s) => ({
          ...s,
          ayah_count: stats.total_ayahs || 6236,
        })
      );

      return c.json({ translations: translationSources });
    } catch (err) {
      if (isD1QuotaError(err)) {
        const staticTrans = await fetchWorkerAssetJson<{ translations?: TranslationSource[] }>(
          c,
          "/data/translations.json",
          true
        );
        if (staticTrans?.translations) {
          return c.json({
            translations: staticTrans.translations.map((s) => ({ ...s, ayah_count: 6236 })),
          });
        }
      }
      throw err;
    }
  })
);

// GET /api/surahs - List all 114 Surahs (static index + Supabase edited meta -> 0 D1 reads)
quranRoutes.get("/surahs", (c) =>
  withEdgeCache(c, 3600, async () => {
    const q = (c.req.query("q") ?? "").trim();
    const place = (c.req.query("place") ?? "").trim().toLowerCase();

    const staticSurahs = await resolveStaticSurahListWithEdits(c);
    if (staticSurahs && staticSurahs.length > 0) {
      return c.json({
        surahs: filterSurahsInMemory(staticSurahs, q, place).map((s) => ({
          ...s,
          loaded_ayahs: s.loaded_ayahs ?? s.ayah_count,
        })),
      });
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

    try {
      if (q) {
        if (containsArabicScript(q)) {
          sql += " ORDER BY s.surah_number ASC";
          const { results } = await c.env.DB.prepare(sql)
            .bind(...params)
            .all<Surah & { loaded_ayahs: number }>();
          return c.json({ surahs: filterSurahsInMemory(results, q, place) });
        }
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
    } catch (err) {
      if (isD1QuotaError(err)) {
        const fallbackStatic = await getStaticSurahIndex(c);
        if (fallbackStatic && fallbackStatic.length > 0) {
          return c.json({
            surahs: filterSurahsInMemory(fallbackStatic, q, place).map((s) => ({
              ...s,
              loaded_ayahs: s.loaded_ayahs ?? s.ayah_count,
            })),
          });
        }
      }
      throw err;
    }
  })
);

// GET /api/surahs/overlay-manifest - Always-fresh list + version timestamps of Surahs with custom edits
quranRoutes.get("/surahs/overlay-manifest", async (c) => {
  const flagsMap = await hybridLoadOverlayFlagsMap(c, { bypassIsolateCache: true });
  if (!flagsMap) {
    return c.json(
      { flaggedSurahs: [], customSurahs: [], fullEditSurahs: [], versions: {} },
      200,
      { "Cache-Control": "no-store" }
    );
  }
  const entries = Array.from(flagsMap.values());
  const versions: Record<string, string> = {};
  for (const entry of entries) {
    versions[String(entry.surah_number)] =
      entry.updated_at ||
      `${entry.has_custom_translations}-${entry.has_edited_ayahs}-${entry.has_full_edits}`;
  }
  return c.json(
    {
      flaggedSurahs: entries.map((e) => e.surah_number),
      customSurahs: entries.filter((e) => e.has_custom_translations === 1).map((e) => e.surah_number),
      fullEditSurahs: entries.filter((e) => e.has_full_edits === 1).map((e) => e.surah_number),
      versions,
    },
    200,
    { "Cache-Control": "no-store" }
  );
});

// GET /api/surahs/:number/overlay - Slim custom edits overlay; Edge-cached when versioned (?v=), fresh no-store when unversioned
quranRoutes.get("/surahs/:number/overlay", async (c) => {
  const surahNumber = Number.parseInt(c.req.param("number"), 10);
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
    return c.json({ error: "Invalid Surah number. Expected 1 to 114." }, 400);
  }

  const version = (c.req.query("v") ?? "").trim();
  const loadFreshOverlay = async () => {
    const staticSurahs = await getStaticSurahIndex(c);
    const staticSurah = staticSurahs?.find((s) => s.surah_number === surahNumber) ?? null;

    const overlay = await hybridLoadSurahOverlay(c, surahNumber, {
      staticSurah,
      bypassIsolateCache: true,
    });
    if (!overlay.surah) {
      return c.json({ error: "Surah not found." }, 404);
    }

    return c.json(overlay);
  };

  if (version) {
    return withEdgeCache(c, 3600, loadFreshOverlay);
  }

  const res = await loadFreshOverlay();
  res.headers.set("Cache-Control", "no-store");
  return res;
});

// GET /api/surahs/:number - Static CDN bundle + Supabase overlay in Worker (fallback to D1 only without ASSETS)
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
      const overlay = await hybridLoadSurahOverlay(c, surahNumber, {
        staticSurah: staticBundle.surah,
        bypassIsolateCache: true,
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

// GET /api/search?q=... - Unified indexed search across Surahs (static-first), Ayahs (multi-word + NFC/Arabic/verse-key), & Articles
quranRoutes.get("/search", (c) =>
  withEdgeCache(c, 21600, async () => {
    const q = (c.req.query("q") ?? "").trim();
    const isSingleArabicSurahLetter = /^[\u0621-\u064A]$/.test(q);
    const parsedSurahNum = parseSurahNumberQuery(q);
    const directVerseKey = parseQuranVerseKeyQuery(q);
    if (!q || (q.length < 2 && parsedSurahNum === null && !isSingleArabicSurahLetter && !directVerseKey)) {
      return c.json({ surahs: [], ayahs: [], articles: [] });
    }

    const resolveSingleVerseKey = async (sNum: number, aNum: number, verseKey: string) => {
      if (sNum >= 1 && sNum <= 114 && aNum >= 1) {
        const staticBundle = await fetchWorkerAssetJson<StaticSurahBundle>(
          c,
          `/data/surahs/${sNum}.json`
        );
        if (staticBundle?.surah && Array.isArray(staticBundle.ayahs)) {
          const overlay = await hybridLoadSurahOverlay(c, sNum, {
            staticSurah: staticBundle.surah,
            bypassIsolateCache: true,
          });
          const merged = mergeSurahWithOverlay(staticBundle, overlay);
          const match = merged.ayahs.find((a) => a.ayah_number === aNum);
          if (match) {
            return {
              surah: merged.surah,
              ayah: {
                ...match,
                surah_name_simple: merged.surah.name_simple,
                surah_name_bengali: merged.surah.name_bengali,
                surah_name_arabic: merged.surah.name_arabic,
              },
            };
          }
        }
      }
      try {
        const exactAyah = await c.env.DB.prepare(
          `SELECT a.*, s.name_simple AS surah_name_simple, s.name_bengali AS surah_name_bengali, s.name_arabic AS surah_name_arabic
           FROM ayahs a
           JOIN surahs s ON s.surah_number = a.surah_number
           WHERE a.verse_key = ?
           LIMIT 1`
        )
          .bind(verseKey)
          .first();
        return exactAyah ? { surah: null, ayah: exactAyah } : null;
      } catch (err) {
        if (isD1QuotaError(err)) return null;
        throw err;
      }
    };

    // Fast lookup for exact verse key queries (e.g. 2:255, ২:২৫৫, 2/255, ২ঃ২৫৫)
    if (directVerseKey) {
      const resolved = await resolveSingleVerseKey(
        directVerseKey.surahNumber,
        directVerseKey.ayahNumber,
        directVerseKey.verseKey
      );
      return c.json({
        surahs: [],
        ayahs: resolved ? [resolved.ayah] : [],
        articles: [],
      });
    }

    const normalizedInput = normalizeBengaliAndUnicodeSearch(
      q.replace(/[%_]/g, " ").replace(/\s+/g, " ")
    );
    const isArabicQuery = containsArabicScript(normalizedInput);
    const arabicClean = isArabicQuery ? normalizeArabicPhrase(normalizedInput) : "";
    // D1 SQLite raises "LIKE or GLOB pattern too complex" when multi-byte UTF-8 LIKE patterns exceed ~50 bytes
    const likeSeed = (isArabicQuery ? arabicClean : foldLatinSearchDiacritics(normalizedInput)) || q;
    const safeLikeToken = likeSeed.slice(0, 14).trim();
    const pattern = `%${safeLikeToken}%`;
    const ftsPhrase = foldLatinSearchDiacritics(normalizedInput).replace(/["']/g, "").trim();
    const num = parsedSurahNum ?? Number.parseInt(bengaliDigitsToAscii(q), 10);

    // Resolve Surahs from immutable static index + Supabase edits (0 D1 reads)
    const staticSurahs = await resolveStaticSurahListWithEdits(c);

    // Support "<Surah Name> <Ayah Number>" e.g. "ফাতিহা ৫" or "baqarah 255"
    let surahAyahDirectHit: unknown = null;
    if (!isArabicQuery && staticSurahs) {
      const nameAndAyahMatch = bengaliDigitsToAscii(normalizedInput)
        .replace(/^(?:surah|sura|সূরা|সুরা|সুরাহ)\s+/i, "")
        .match(/^(.+?)\s+(\d{1,3})$/);
      if (nameAndAyahMatch) {
        const surahPrefix = nameAndAyahMatch[1].trim();
        const targetAyahNum = Number.parseInt(nameAndAyahMatch[2], 10);
        const matchedSurah = staticSurahs.find(
          (s) => targetAyahNum >= 1 && targetAyahNum <= s.ayah_count && matchesSurahSearch(s, surahPrefix)
        );
        if (matchedSurah) {
          const hit = await resolveSingleVerseKey(
            matchedSurah.surah_number,
            targetAyahNum,
            `${matchedSurah.surah_number}:${targetAyahNum}`
          );
          if (hit) surahAyahDirectHit = hit.ayah;
        }
      }
    }

    const filterSurahsForSearch = (list: Surah[]) => {
      if (isSingleArabicSurahLetter) {
        const target = normalizeArabicPhrase(q);
        return list.filter((s) => normalizeArabicPhrase(s.name_arabic) === target);
      }
      return filterSurahsInMemory(list, q, "").slice(0, 12);
    };

    const surahsPromise = staticSurahs
      ? Promise.resolve({
          results: filterSurahsForSearch(staticSurahs),
        })
      : (isArabicQuery
          ? c.env.DB.prepare("SELECT * FROM surahs ORDER BY surah_number ASC")
              .all<Surah>()
              .then((r) => ({ results: filterSurahsForSearch(r.results) }))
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
              .all<Surah>()
        ).catch(async (err) => {
          if (isD1QuotaError(err)) {
            const fallbackStatic = await getStaticSurahIndex(c);
            return { results: fallbackStatic ? filterSurahsForSearch(fallbackStatic) : [] };
          }
          throw err;
        });

    const runFtsOrLikeSubquery = async (
      subqueryWhere: string,
      subqueryBinds: string[]
    ): Promise<unknown[]> => {
      const res = await c.env.DB.prepare(
        `SELECT a.*, s.name_simple AS surah_name_simple, s.name_bengali AS surah_name_bengali, s.name_arabic AS surah_name_arabic
         FROM (
           SELECT ayah_id FROM ayah_search_fts WHERE ${subqueryWhere} LIMIT 45
         ) f
         JOIN ayahs a ON a.id = f.ayah_id
         JOIN surahs s ON s.surah_number = a.surah_number
         ORDER BY CASE WHEN a.verse_key = ? THEN 0 ELSE 1 END, a.surah_number ASC, a.ayah_number ASC
         LIMIT 30`
      )
        .bind(...subqueryBinds, q)
        .all();
      return res.results;
    };

    const queryAyahs = async (): Promise<{ results: unknown[] }> => {
      if (isSingleArabicSurahLetter) {
        return { results: [] };
      }

      if (isArabicQuery) {
        const arabicTokens = arabicClean
          .split(/\s+/)
          .map((tok) => tok.replace(/["'%_]/g, "").trim())
          .filter(Boolean);
        if (arabicClean.length < 2 || arabicTokens.length === 0) {
          return { results: [] };
        }

        const ftsTokens = arabicTokens.filter((tok) => tok.length >= 3).slice(0, 5);
        const shortTokens = arabicTokens
          .filter((tok) => tok.length >= 2 && tok.length < 3)
          .slice(0, 3);

        // 1. Primary: Supabase PostgreSQL search (0 D1 reads)
        const pgMatches = await hybridSearchAyahs(c, {
          rawQuery: q,
          isArabicQuery: true,
          ftsTokens,
          shortTokens,
          ftsPhrase,
        });
        if (pgMatches !== null) {
          return { results: pgMatches };
        }

        // 2. Secondary fallback: D1 FTS5 trigram index
        try {
          if (ftsTokens.length > 0) {
            const matchExpr = ftsTokens.map((tok) => `"${tok}"`).join(" ");
            if (shortTokens.length === 0) {
              const rows = await runFtsOrLikeSubquery("ayah_search_fts MATCH ?", [matchExpr]);
              return { results: rows };
            }
            const whereParts = [
              "ayah_search_fts MATCH ?",
              ...shortTokens.map(() => "(' ' || search_text || ' ') LIKE ?"),
            ];
            const binds = [matchExpr, ...shortTokens.map((tok) => `% ${tok} %`)];
            const rows = await runFtsOrLikeSubquery(whereParts.join(" AND "), binds);
            return { results: rows };
          }

          if (shortTokens.length > 0) {
            const wordWhere = shortTokens
              .map(() => "(' ' || search_text || ' ') LIKE ?")
              .join(" AND ");
            const exactWordRows = await runFtsOrLikeSubquery(
              wordWhere,
              shortTokens.map((tok) => `% ${tok} %`)
            );
            if (exactWordRows.length > 0 || shortTokens.length > 1) {
              return { results: exactWordRows };
            }
            const prefixRows = await runFtsOrLikeSubquery("search_text LIKE ?", [
              `%${shortTokens[0].slice(0, 12)}%`,
            ]);
            return { results: prefixRows };
          }
          return { results: [] };
        } catch (err) {
          if (!isMissingTableError(err)) throw err;
          return c.env.DB.prepare(
            `SELECT a.*, s.name_simple AS surah_name_simple, s.name_bengali AS surah_name_bengali, s.name_arabic AS surah_name_arabic
             FROM ayahs a
             JOIN surahs s ON s.surah_number = a.surah_number
             WHERE a.arabic_text LIKE ?
             ORDER BY a.surah_number ASC, a.ayah_number ASC
             LIMIT 30`
          )
            .bind(`%${q.slice(0, 14)}%`)
            .all();
        }
      }

      const queryTokens = tokenizeNonArabicAyahQuery(normalizedInput);
      const cleanTokens = queryTokens.filter((tok) => tok.length >= 2);
      if (cleanTokens.length === 0 && !surahAyahDirectHit) {
        return { results: [] };
      }

      if (cleanTokens.length === 0 && surahAyahDirectHit) {
        return { results: [surahAyahDirectHit] };
      }

      // 1. Primary: Supabase PostgreSQL search (0 D1 reads)
      const pgMatches = await hybridSearchAyahs(c, {
        rawQuery: q,
        isArabicQuery: false,
        ftsTokens: cleanTokens,
        shortTokens: [],
        ftsPhrase,
      });
      if (pgMatches !== null) {
        if (!surahAyahDirectHit) return { results: pgMatches };
        const directVk = (surahAyahDirectHit as { verse_key?: string }).verse_key;
        const rest = pgMatches.filter((m) => (m as { verse_key?: string }).verse_key !== directVk);
        return { results: [surahAyahDirectHit, ...rest] };
      }

      // 2. Secondary fallback: D1 FTS5 trigram index (multi-token AND + Bengali NFC/NFD variants)
      try {
        const ftsGroups: string[] = [];
        const shortWhereParts: string[] = [];
        const shortBinds: string[] = [];

        for (const token of cleanTokens) {
          const variants = expandSearchTokenVariants(token);
          const sanitizedVariants = Array.from(
            new Set(
              variants
                .map((v) => v.replace(/["'`*?():<>^+%_]/g, " ").replace(/\s+/g, " ").trim())
                .filter(Boolean)
            )
          );
          const longVariants = sanitizedVariants.filter((v) => v.length >= 3);
          if (longVariants.length > 0) {
            ftsGroups.push(
              longVariants.length === 1
                ? `"${longVariants[0]}"`
                : `(${longVariants.map((v) => `"${v}"`).join(" OR ")})`
            );
          } else if (sanitizedVariants.length > 0) {
            const orParts = sanitizedVariants.map(() => "search_text LIKE ?");
            shortWhereParts.push(`(${orParts.join(" OR ")})`);
            for (const v of sanitizedVariants) {
              shortBinds.push(`%${v.slice(0, 14)}%`);
            }
          }
        }

        let rows: unknown[] = [];
        if (ftsGroups.length > 0 && shortWhereParts.length === 0) {
          rows = await runFtsOrLikeSubquery("ayah_search_fts MATCH ?", [ftsGroups.join(" AND ")]);
        } else if (ftsGroups.length > 0 && shortWhereParts.length > 0) {
          rows = await runFtsOrLikeSubquery(
            `ayah_search_fts MATCH ? AND ${shortWhereParts.join(" AND ")}`,
            [ftsGroups.join(" AND "), ...shortBinds]
          );
        } else if (shortWhereParts.length > 0) {
          rows = await runFtsOrLikeSubquery(shortWhereParts.join(" AND "), shortBinds);
        }

        if (!surahAyahDirectHit) return { results: rows };
        const directVk = (surahAyahDirectHit as { verse_key?: string }).verse_key;
        const rest = rows.filter((m) => (m as { verse_key?: string }).verse_key !== directVk);
        return { results: [surahAyahDirectHit, ...rest] };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err ?? "");
        if (/fts5:\s*syntax error/i.test(msg)) {
          return { results: surahAyahDirectHit ? [surahAyahDirectHit] : [] };
        }
        if (!isMissingTableError(err)) throw err;
        const fallback = await c.env.DB.prepare(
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
        if (!surahAyahDirectHit) return fallback;
        const directVk = (surahAyahDirectHit as { verse_key?: string }).verse_key;
        const rest = fallback.results.filter((m) => (m as { verse_key?: string }).verse_key !== directVk);
        return { results: [surahAyahDirectHit, ...rest] };
      }
    };

    const communityDb = getCommunityDb(c);
    const queryArticles = async () => {
      if (isSingleArabicSurahLetter) return [];
      return runWithArticleCategoriesSchema(communityDb, async () => {
        const rawMatches = await communityDb.all<{
          id: number;
          slug: string;
          title: string;
          title_bn: string;
          excerpt: string;
          category: string;
          categories?: string;
          tags: string;
          published_at: string | null;
        }>(
          `SELECT id, slug, title, title_bn, excerpt, category, COALESCE(categories, '[]') AS categories, COALESCE(tags, '[]') AS tags, published_at
           FROM articles
           WHERE is_published = 1
             AND (title ${communityDb.ilike} ? OR title_bn ${communityDb.ilike} ? OR excerpt ${communityDb.ilike} ? OR content ${communityDb.ilike} ? OR category ${communityDb.ilike} ? OR COALESCE(categories, '[]') ${communityDb.ilike} ? OR COALESCE(tags, '[]') ${communityDb.ilike} ?)
           ORDER BY published_at DESC
           LIMIT 10`,
          [pattern, pattern, pattern, pattern, pattern, pattern, pattern]
        );
        if (!isArabicQuery || rawMatches.length >= 5) {
          return rawMatches;
        }

        const candidates = await communityDb.all<{
          id: number;
          slug: string;
          title: string;
          title_bn: string;
          excerpt: string;
          content: string;
          category: string;
          categories?: string;
          tags: string;
          published_at: string | null;
        }>(
          `SELECT id, slug, title, title_bn, excerpt, content, category, COALESCE(categories, '[]') AS categories, COALESCE(tags, '[]') AS tags, published_at
           FROM articles
           WHERE is_published = 1
           ORDER BY published_at DESC
           LIMIT 60`
        );
        return candidates
          .filter(
            (art) =>
              matchesTextOrNormalizedArabic(art.title, normalizedInput) ||
              matchesTextOrNormalizedArabic(art.title_bn, normalizedInput) ||
              matchesTextOrNormalizedArabic(art.excerpt, normalizedInput) ||
              matchesTextOrNormalizedArabic(art.content, normalizedInput)
          )
          .slice(0, 10)
          .map(({ content: _c, ...rest }) => rest);
      });
    };

    const [surahsRes, ayahsRes, articleResults] = await Promise.all([
      surahsPromise,
      queryAyahs().catch((err) => {
        if (isD1QuotaError(err)) {
          return { results: [] as unknown[] };
        }
        throw err;
      }),
      queryArticles(),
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

    const flagsMap = await hybridLoadOverlayFlagsMap(c);
    const keyMeta = uniqueKeys.map((verseKey) => {
      const [sStr, aStr] = verseKey.split(":");
      return {
        verseKey,
        surahNumber: Number.parseInt(sStr, 10),
        ayahNumber: Number.parseInt(aStr, 10),
      };
    });
    const fullEditKeys =
      flagsMap === null
        ? []
        : keyMeta
            .filter((m) => {
              const flag = flagsMap.get(m.surahNumber);
              return flag?.has_full_edits === 1 || flag?.has_edited_ayahs === 1;
            })
            .map((m) => m.verseKey);

    if (c.env.ASSETS) {
      const bucketIds = Array.from(
        new Set(keyMeta.map((m) => getPreviewBucketForSurah(m.surahNumber)))
      );
      const [shardResults, editedAyahMap] = await Promise.all([
        Promise.all(
          bucketIds.map((bId) =>
            fetchWorkerAssetJson<StaticAyahPreviewMap>(c, `/data/previews/${bId}.json`, true)
          )
        ),
        fullEditKeys.length > 0
          ? hybridLoadEditedAyahsByVerseKeys(c, fullEditKeys)
          : Promise.resolve(new Map()),
      ]);
      if (shardResults.every((s) => s !== null) && editedAyahMap !== null) {
        const mergedPreviews: StaticAyahPreviewMap = Object.assign({}, ...shardResults);
        const flaggedKeys =
          flagsMap === null
            ? uniqueKeys
            : keyMeta
                .filter((m) => flagsMap.get(m.surahNumber)?.has_custom_translations === 1)
                .map((m) => m.verseKey);

        const customRows =
          flaggedKeys.length > 0
            ? await hybridLoadCustomTranslationsByVerseKeys(c, flaggedKeys)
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
            const liveEdited = editedAyahMap.get(m.verseKey);
            return {
              verse_key: m.verseKey,
              surah_number: m.surahNumber,
              ayah_number: m.ayahNumber,
              arabic_text: liveEdited?.arabic_text ?? p.a,
              translation_bn: liveEdited?.translation_bn ?? p.b,
              translation_en: liveEdited?.translation_en ?? p.e,
              amilus_bn: liveCustom?.amilus_bn ?? p.cb ?? "",
              amilus_en: liveCustom?.amilus_en ?? p.ce ?? "",
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null)
          .sort((x, y) => x.surah_number - y.surah_number || x.ayah_number - y.ayah_number);

        return c.json({ ayahs });
      }
    }

    const customRowsPromise = hybridLoadCustomTranslationsByVerseKeys(c, uniqueKeys);
    const placeholders = uniqueKeys.map(() => "?").join(", ");
    try {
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
        customRowsPromise,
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
    } catch (err) {
      if (isD1QuotaError(err)) {
        const bucketIds = Array.from(
          new Set(keyMeta.map((m) => getPreviewBucketForSurah(m.surahNumber)))
        );
        const shardResults = await Promise.all(
          bucketIds.map((bId) =>
            fetchWorkerAssetJson<StaticAyahPreviewMap>(c, `/data/previews/${bId}.json`, true)
          )
        );
        const mergedPreviews: StaticAyahPreviewMap = Object.assign(
          {},
          ...shardResults.filter((s): s is StaticAyahPreviewMap => s !== null)
        );
        const customRows = await customRowsPromise.catch(() => []);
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
          .filter((item): item is NonNullable<typeof item> => item !== null);
        return c.json({ ayahs });
      }
      throw err;
    }
  })
);
