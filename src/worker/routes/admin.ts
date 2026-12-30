import { type Context, Hono } from "hono";
import { z } from "zod";
import type {
  Article,
  Ayah,
  AyahTranslation,
  AyahWord,
  DonationFund,
  DonationRecord,
  MemberProfile,
  SocialActivity,
  Subscriber,
  VolunteerApplication,
} from "../../shared/types";
import {
  type AppEnv,
  PASSWORD_RESET_TTL_MINUTES,
  issuePasswordResetToken,
  requireAdmin,
  resolveCanonicalBaseUrl,
} from "../lib/auth";
import { purgeEdgeCache } from "../lib/cache";
import { isD1QuotaError, runWithCommentsTable } from "../lib/comments";
import {
  getCommunityDb,
  isHybridPostgresEnabled,
  isPgCircuitOpen,
  openHyperdrivePostgresDirect,
} from "../lib/hybrid-db";
import {
  bootstrapSupabaseSchema,
  getHybridParityStatus,
  syncDynamicTablesFromD1ToSupabase,
} from "../lib/hybrid-migration";
import {
  buildAutoExcerpt,
  looksLikeHtml,
  sanitizePostHtml,
  stripHtmlToText,
} from "../../shared/post-html";
import {
  normalizeArticleRecord,
  parseArticleTags,
  serializeArticleTags,
} from "../../shared/site-settings";
import {
  createArticleTaxonomyItem,
  deleteArticleTaxonomyItem,
  listArticleTaxonomies,
  loadPageCopy,
  loadSocialLinks,
  renameArticleTaxonomyItem,
  savePageCopy,
  saveSocialLinks,
  upsertArticleTaxonomies,
} from "../lib/site-store";
import { sanitizePageCopySettings } from "../../shared/page-copy";
import {
  buildFallbackTranslationsForAyah,
  clearIsolateStatsCache,
  type CustomTranslationRowInput,
  hydrateSurahIntoDb,
  isMissingTableError,
  loadActiveTranslationSources,
  loadSurahWithAyahs,
  refreshAyahSearchEntry,
  refreshQuranStatsCache,
  refreshSurahOverlayFlag,
  refreshSurahSearchEntries,
  resyncSurahCustomTranslationsFromDb,
  upsertCustomTranslationOverlayRows,
} from "../lib/quran-hydrator";
import { mergeSurahWithOverlay, type StaticSurahBundle } from "../../shared/quran-overlay";
import { isEditorialTranslationSlug, normalizeTranslationSlug } from "../../shared/quran-search";
import {
  clearPostgresOverlayIsolateCache,
  fetchWorkerAssetJson,
  hybridLoadQuranStats,
  hybridLoadSurahOverlay,
  seedPgFullQuranFromD1,
  seedPgQuranSearchFromAssets,
  syncSurahOverlayToSupabaseIfEnabled,
} from "../lib/quran-overlay-hybrid";
import { warmArticleTranslations } from "../lib/translator";

function scheduleArticleTranslationWarmup(
  c: Context<AppEnv>,
  article: (Omit<Article, "tags"> & { tags: string[] }) | null
): void {
  if (!article || article.is_published !== 1) return;
  try {
    const ctx = c.executionCtx;
    const usePg = isHybridPostgresEnabled(c.env) && !isPgCircuitOpen();
    ctx.waitUntil(
      (async () => {
        // Dedicated Postgres connection for background warmup so request cleanup never terminates it early
        const bgDb = usePg ? openHyperdrivePostgresDirect(c.env) : null;
        try {
          await warmArticleTranslations(article, {
            env: c.env,
            db: bgDb,
          });
        } finally {
          await bgDb?.close().catch(() => {});
        }
      })().catch(() => {})
    );
  } catch {
    // Outside Worker ExecutionContext (e.g., local test harness)
  }
}

export const adminRoutes = new Hono<AppEnv>();

// Protect every /api/admin/* route
adminRoutes.use("*", requireAdmin);

async function purgeQuranCache(c: Context<AppEnv>, surahNumber?: number): Promise<void> {
  clearIsolateStatsCache();
  clearPostgresOverlayIsolateCache();
  const paths = [
    "/api/surahs",
    "/api/surahs?place=makkah",
    "/api/surahs?place=madinah",
    "/api/surahs/overlay-manifest",
    "/api/translations",
    "/api/notifications",
    "/api/health",
    "/sitemap.xml",
    "/sitemap-main.xml",
  ];
  if (surahNumber) {
    paths.push(`/api/surahs/${surahNumber}`);
    paths.push(`/api/surahs/${surahNumber}/overlay`);
  }
  await purgeEdgeCache(c, paths, ["/api/search", "/api/surahs", "/api/ayahs/by-keys", "/api/notifications", "/sitemap"]);
}

async function purgeArticlesCache(c: Context<AppEnv>, slug?: string): Promise<void> {
  const paths = ["/api/articles", "/api/articles?limit=3", "/api/home", "/api/notifications", "/api/health", "/sitemap.xml", "/sitemap-main.xml"];
  if (slug) paths.push(`/api/articles/${encodeURIComponent(slug)}`);
  await purgeEdgeCache(c, paths, ["/api/articles", "/api/home", "/api/search", "/api/notifications", "/sitemap"]);
}

async function purgeWelfareCache(c: Context<AppEnv>, fundSlug?: string): Promise<void> {
  const paths = [
    "/api/funds",
    "/api/funds?featured=1",
    "/api/activities",
    "/api/activities?featured=1",
    "/api/home",
    "/api/notifications",
    "/api/health",
    "/sitemap.xml",
    "/sitemap-main.xml",
  ];
  if (fundSlug) paths.push(`/api/funds/${encodeURIComponent(fundSlug)}`);
  await purgeEdgeCache(c, paths, ["/api/funds", "/api/activities", "/api/home", "/api/notifications", "/sitemap"]);
}

const updateSurahSchema = z.object({
  name_arabic: z.string().trim().min(1),
  name_simple: z.string().trim().min(1),
  name_english: z.string().trim().min(1),
  name_bengali: z.string().trim().min(1),
  revelation_place: z.enum(["makkah", "madinah"]),
  bismillah_pre: z.union([z.boolean(), z.number().int().min(0).max(1)]),
  summary_bn: z.string().optional().default(""),
  summary_en: z.string().optional().default(""),
});

const wordInputSchema = z.object({
  id: z.number().int().positive().optional(),
  word_position: z.number().int().min(1),
  arabic_word: z.string().trim().min(1),
  transliteration: z.string().optional().default(""),
  transliteration_bn: z.string().optional().default(""),
  meaning_bn: z.string().optional().default(""),
  meaning_en: z.string().optional().default(""),
  audio_url: z.string().optional().default(""),
});

const ayahTranslationInputSchema = z.object({
  source_slug: z.string().trim().min(1),
  translation_text: z.string().default(""),
});

const updateAyahSchema = z.object({
  surah_number: z.number().int().min(1).max(114).optional(),
  ayah_number: z.number().int().min(1).max(286).optional(),
  verse_key: z.string().trim().min(3).max(12).optional(),
  arabic_text: z.string().trim().min(1),
  transliteration: z.string().optional().default(""),
  transliteration_bn: z.string().optional().default(""),
  translation_bn: z.string().optional(),
  translation_en: z.string().optional(),
  tafsir_note_bn: z.string().optional().default(""),
  tafsir_note_en: z.string().optional().default(""),
  words: z.array(wordInputSchema).optional(),
  translations: z.array(ayahTranslationInputSchema).optional(),
});

const createAyahSchema = updateAyahSchema.extend({
  surah_number: z.number().int().min(1).max(114),
  ayah_number: z.number().int().min(1).max(286),
  juz_number: z.number().int().min(1).max(30).optional().default(1),
  page_number: z.number().int().min(1).max(604).optional().default(1),
});

const articleSchema = z
  .object({
    slug: z.string().trim().max(160).optional().default(""),
    title: z.string().trim().max(240).optional().default(""),
    title_bn: z.string().trim().max(240).optional().default(""),
    excerpt: z.string().trim().max(2000).optional().default(""),
    content: z.string().trim().min(2, "প্রবন্ধের মূল লেখা অন্তত ২ অক্ষরের হতে হবে।"),
    category: z.string().trim().max(80).optional().default("Quranic Reflections"),
    tags: z.union([z.array(z.string().trim().max(50)), z.string()]).optional().default([]),
    cover_image: z.string().trim().max(500).optional().default(""),
    author_name: z.string().trim().max(120).optional().default("আমিলুস সালিহাত সম্পাদকীয়"),
    reading_time_minutes: z.number().int().min(1).max(120).optional(),
    is_published: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    const hasTitle = data.title_bn.trim().length >= 2 || data.title.trim().length >= 2;
    if (!hasTitle) {
      ctx.addIssue({
        code: "custom",
        path: ["title_bn"],
        message: "প্রবন্ধের শিরোনাম কমপক্ষে ২ অক্ষরের হতে হবে। (Article title is required.)",
      });
    }
    if (stripHtmlToText(data.content).length < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["content"],
        message: "প্রবন্ধের মূল লেখা ফাঁকা রাখা যাবে না। (Article content is required.)",
      });
    }
  });

function toSlug(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base.length >= 2 ? base.slice(0, 140) : `article-${Date.now().toString(36)}`;
}

function estimateReadingMinutes(content: string): number {
  const words = stripHtmlToText(content).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

function cleanArticleBody(raw: string): string {
  return looksLikeHtml(raw) ? sanitizePostHtml(raw) : raw;
}

// GET /api/admin/overview - Dashboard summary stats (Quran snapshot via Supabase/RAM cache + Dynamic counts from Supabase Primary)
adminRoutes.get("/overview", async (c) => {
  const db = getCommunityDb(c);
  const [quranStats, dynamicRow] = await Promise.all([
    hybridLoadQuranStats(c),
    db.first<Record<string, number>>(
      `SELECT
         (SELECT COUNT(*) FROM articles WHERE is_published = 1) AS published_articles,
         (SELECT COUNT(*) FROM articles WHERE is_published = 0) AS draft_articles,
         (SELECT COUNT(*) FROM subscribers WHERE status = 'active') AS active_subscribers,
         (SELECT COUNT(*) FROM members) AS total_members,
         (SELECT COUNT(*) FROM donation_funds WHERE is_active = 1) AS active_funds,
         (SELECT COUNT(*) FROM social_activities) AS total_activities,
         (SELECT COUNT(*) FROM donations WHERE payment_status = 'pending') AS pending_donations,
         (SELECT COALESCE(SUM(amount), 0) FROM donations WHERE payment_status = 'verified') AS verified_donations_amount,
         (SELECT COALESCE(SUM(raised_amount), 0) FROM donation_funds WHERE is_active = 1) AS total_funds_raised,
         (SELECT COUNT(*) FROM volunteers) AS total_volunteers`
    ),
  ]);

  return c.json({
    stats: {
      ...quranStats,
      ...(dynamicRow ?? {}),
    },
  });
});

// GET /api/admin/hybrid/status - Compare D1 vs Supabase PostgreSQL table parity
adminRoutes.get("/hybrid/status", async (c) => {
  const activeDb = getCommunityDb(c);
  const directPg = openHyperdrivePostgresDirect(c.env);
  if (directPg) {
    try {
      const status = await getHybridParityStatus(c.env.DB, directPg);
      return c.json({
        ...status,
        primary: activeDb.isPostgres ? "supabase_postgres" : "d1",
        secondary: "d1",
        failoverActive: !activeDb.isPostgres,
        activeBackend: activeDb.isPostgres ? "supabase_postgres" : "d1",
      });
    } finally {
      await directPg.close();
    }
  }
  const status = await getHybridParityStatus(c.env.DB, activeDb);
  return c.json({
    ...status,
    primary: activeDb.isPostgres ? "supabase_postgres" : "d1",
    secondary: "d1",
    failoverActive: false,
    activeBackend: activeDb.isPostgres ? "supabase_postgres" : "d1",
  });
});

// POST /api/admin/hybrid/bootstrap-schema - Idempotent schema/constraint sync on Supabase PostgreSQL
adminRoutes.post("/hybrid/bootstrap-schema", async (c) => {
  const directPg = openHyperdrivePostgresDirect(c.env);
  if (!directPg) {
    return c.json({ error: "Supabase Hyperdrive PostgreSQL is not configured in this environment." }, 400);
  }
  try {
    await bootstrapSupabaseSchema(directPg);
    return c.json({ ok: true });
  } finally {
    await directPg.close();
  }
});

// POST /api/admin/hybrid/migrate-from-d1 - Idempotent Supabase schema setup + D1 dynamic data copy
adminRoutes.post("/hybrid/migrate-from-d1", async (c) => {
  const directPg = openHyperdrivePostgresDirect(c.env);
  if (!directPg) {
    return c.json({ error: "Supabase Hyperdrive PostgreSQL is not configured in this environment." }, 400);
  }
  try {
    const result = await syncDynamicTablesFromD1ToSupabase(c.env.DB, directPg);
    const searchSeeded = await seedPgQuranSearchFromAssets(c, directPg).catch(() => 0);
    return c.json({ ok: true, ...result, searchSeeded });
  } finally {
    await directPg.close();
  }
});

// POST /api/admin/hybrid/seed-search - Seed Supabase Quran full-text search index in bounded Surah chunks
adminRoutes.post("/hybrid/seed-search", async (c) => {
  const directPg = openHyperdrivePostgresDirect(c.env);
  if (!directPg) {
    return c.json({ error: "Supabase Hyperdrive PostgreSQL is not configured in this environment." }, 400);
  }
  const body = (await c.req.json().catch(() => ({}))) as {
    startSurah?: number;
    endSurah?: number;
    reset?: boolean;
  };
  const startSurah = Number.isInteger(Number(body?.startSurah))
    ? Math.max(1, Math.min(114, Number(body.startSurah)))
    : 1;
  const endSurah = Number.isInteger(Number(body?.endSurah))
    ? Math.max(startSurah, Math.min(114, Number(body.endSurah)))
    : 114;
  try {
    if (body?.reset) {
      await directPg.run("DELETE FROM quran_ayah_search").catch(() => {});
    }
    const seeded = await seedPgQuranSearchFromAssets(c, directPg, { startSurah, endSurah });
    const countRow = await directPg
      .first<{ cnt: number }>("SELECT COUNT(*)::int AS cnt FROM quran_ayah_search")
      .catch(() => null);
    return c.json({ ok: true, startSurah, endSurah, seeded, totalIndexed: countRow?.cnt ?? seeded });
  } finally {
    await directPg.close();
  }
});

// POST /api/admin/hybrid/seed-quran-full - Permanently pull & sync full Surahs, Ayahs, Translations, and Word-by-Word from D1 into Supabase
adminRoutes.post("/hybrid/seed-quran-full", async (c) => {
  const directPg = openHyperdrivePostgresDirect(c.env);
  if (!directPg) {
    return c.json({ error: "Supabase Hyperdrive PostgreSQL is not configured in this environment." }, 400);
  }
  const body = (await c.req.json().catch(() => ({}))) as {
    startSurah?: number;
    endSurah?: number;
  };
  const startSurah = Number.isInteger(Number(body?.startSurah))
    ? Math.max(1, Math.min(114, Number(body.startSurah)))
    : 1;
  const endSurah = Number.isInteger(Number(body?.endSurah))
    ? Math.max(startSurah, Math.min(114, Number(body.endSurah)))
    : 114;
  try {
    const synced = await seedPgFullQuranFromD1(c.env.DB, directPg, { startSurah, endSurah });
    return c.json({ ok: true, startSurah, endSurah, ...synced });
  } finally {
    await directPg.close();
  }
});

// GET /api/admin/surahs/:number - Serve fresh Surah via Static CDN + live Supabase overlay (fallback to D1 direct in local tests)
adminRoutes.get("/surahs/:number", async (c) => {
  const surahNumber = Number.parseInt(c.req.param("number"), 10);
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
    return c.json({ error: "Invalid Surah number. Expected 1 to 114." }, 400);
  }

  if (isHybridPostgresEnabled(c.env) && !isPgCircuitOpen() && c.env.ASSETS) {
    const staticBundle = await fetchWorkerAssetJson<StaticSurahBundle>(
      c,
      `/data/surahs/${surahNumber}.json`
    );
    if (staticBundle?.surah && Array.isArray(staticBundle.ayahs)) {
      const [overlay, d1AyahRows, d1EditorialRows, d1WordRows] = await Promise.all([
        hybridLoadSurahOverlay(c, surahNumber, {
          staticSurah: staticBundle.surah,
          bypassIsolateCache: true,
        }),
        c.env.DB.prepare(
          `SELECT id, ayah_number, tafsir_note_bn, tafsir_note_en, updated_at
           FROM ayahs
           WHERE surah_number = ?
           ORDER BY ayah_number ASC`
        )
          .bind(surahNumber)
          .all<{
            id: number;
            ayah_number: number;
            tafsir_note_bn: string | null;
            tafsir_note_en: string | null;
            updated_at: string | null;
          }>(),
        c.env.DB.prepare(
          `SELECT a.ayah_number, at.source_slug, at.language, at.translation_text
           FROM ayah_translations at
           INNER JOIN ayahs a ON a.id = at.ayah_id
           WHERE a.surah_number = ?
             AND at.source_slug IN ('amilus_bn', 'amilus_en')`
        )
          .bind(surahNumber)
          .all<{
            ayah_number: number;
            source_slug: string;
            language: "bn" | "en";
            translation_text: string;
          }>()
          .catch(() => ({
            results: [] as Array<{
              ayah_number: number;
              source_slug: string;
              language: "bn" | "en";
              translation_text: string;
            }>,
          })),
        c.env.DB.prepare(
          `SELECT aw.id, a.ayah_number, aw.word_position
           FROM ayah_words aw
           INNER JOIN ayahs a ON a.id = aw.ayah_id
           WHERE a.surah_number = ?`
        )
          .bind(surahNumber)
          .all<{ id: number; ayah_number: number; word_position: number }>(),
      ]);

      const d1AyahByNumber = new Map(
        (d1AyahRows.results ?? []).map((row) => [Number(row.ayah_number), row])
      );
      const d1EditorialByAyah = new Map<
        number,
        Map<string, { language: "bn" | "en"; translation_text: string }>
      >();
      for (const row of d1EditorialRows.results ?? []) {
        const num = Number(row.ayah_number);
        const bySlug = d1EditorialByAyah.get(num) ?? new Map();
        bySlug.set(row.source_slug, {
          language: row.language === "en" ? "en" : "bn",
          translation_text: row.translation_text,
        });
        d1EditorialByAyah.set(num, bySlug);
      }
      const d1WordIdByKey = new Map(
        (d1WordRows.results ?? []).map((row) => [
          `${Number(row.ayah_number)}:${Number(row.word_position)}`,
          Number(row.id),
        ])
      );

      if (overlay.surah && d1AyahByNumber.size >= staticBundle.ayahs.length) {
        const merged = mergeSurahWithOverlay(staticBundle, overlay);
        const remappedAyahs = merged.ayahs.map((ayah) => {
          const d1Row = d1AyahByNumber.get(ayah.ayah_number);
          const realAyahId = d1Row ? Number(d1Row.id) : ayah.id;
          const d1Custom = d1EditorialByAyah.get(ayah.ayah_number);

          let translations = Array.isArray(ayah.translations) ? [...ayah.translations] : [];
          if (d1Custom && d1Custom.size > 0) {
            const bySlug = new Map(translations.map((tr) => [tr.source_slug, tr]));
            for (const [slug, custom] of d1Custom.entries()) {
              const existingTr = bySlug.get(slug);
              if (existingTr) {
                bySlug.set(slug, {
                  ...existingTr,
                  translation_text: custom.translation_text,
                });
              } else {
                bySlug.set(slug, {
                  source_slug: slug,
                  language: custom.language,
                  name_bn:
                    slug === "amilus_bn" ? "আমিলুস সালিহাত (বাংলা)" : "Amilus Salihat (ইংরেজি)",
                  name_en:
                    slug === "amilus_bn" ? "Amilus Salihat (Bengali)" : "Amilus Salihat (English)",
                  author_bn: "আমিলুস সালিহাত সম্পাদনা পরিষদ",
                  author_en: "Amilus Salihat Editorial Board",
                  translation_text: custom.translation_text,
                });
              }
            }
            translations = Array.from(bySlug.values());
          }

          return {
            ...ayah,
            id: realAyahId,
            tafsir_note_bn: d1Row?.tafsir_note_bn ?? ayah.tafsir_note_bn,
            tafsir_note_en: d1Row?.tafsir_note_en ?? ayah.tafsir_note_en,
            updated_at: d1Row?.updated_at ?? ayah.updated_at,
            translations,
            words: (ayah.words ?? []).map((w) => ({
              ...w,
              id: d1WordIdByKey.get(`${ayah.ayah_number}:${w.word_position}`) ?? w.id,
              ayah_id: realAyahId,
            })),
          };
        });

        return c.json({
          surah: merged.surah,
          ayahs: remappedAyahs,
          translation_sources: merged.translation_sources,
          source: "supabase-admin-hybrid",
        });
      }
    }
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
    source: "d1-admin-direct",
  });
});

// POST /api/admin/cache/purge - Purge Edge & L1 caches (e.g. after direct Cloudflare D1 Studio SQL edits)
adminRoutes.post("/cache/purge", async (c) => {
  const body = await c.req.json().catch(() => ({})) as { surahNumber?: number; refreshSearch?: boolean };
  const surahNum =
    typeof body.surahNumber === "number" && Number.isInteger(body.surahNumber) && body.surahNumber >= 1 && body.surahNumber <= 114
      ? body.surahNumber
      : undefined;

  clearIsolateStatsCache();
  clearPostgresOverlayIsolateCache();
  if (surahNum) {
    await resyncSurahCustomTranslationsFromDb(c.env.DB, surahNum);
  }
  await Promise.all([
    surahNum
      ? Promise.all([
          refreshSurahSearchEntries(c.env.DB, surahNum),
          refreshSurahOverlayFlag(c.env.DB, surahNum, { recomputeFromTables: true }),
        ])
      : Promise.resolve(),
  ]);
  await syncSurahOverlayToSupabaseIfEnabled(c, surahNum);
  await Promise.all([
    purgeQuranCache(c, surahNum),
    purgeArticlesCache(c),
    purgeWelfareCache(c),
  ]);

  return c.json({ ok: true, purgedSurah: surahNum ?? null });
});

// PUT /api/admin/surahs/:number - Edit Surah metadata
adminRoutes.put("/surahs/:number", async (c) => {
  const surahNumber = Number.parseInt(c.req.param("number"), 10);
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
    return c.json({ error: "Invalid Surah number." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateSurahSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid Surah data." }, 400);
  }

  const bismillahInt =
    typeof parsed.data.bismillah_pre === "boolean"
      ? parsed.data.bismillah_pre
        ? 1
        : 0
      : parsed.data.bismillah_pre;

  await c.env.DB.prepare(
    `UPDATE surahs SET
       name_arabic = ?,
       name_simple = ?,
       name_english = ?,
       name_bengali = ?,
       revelation_place = ?,
       bismillah_pre = ?,
       summary_bn = ?,
       summary_en = ?,
       updated_at = datetime('now')
     WHERE surah_number = ?`
  )
    .bind(
      parsed.data.name_arabic,
      parsed.data.name_simple,
      parsed.data.name_english,
      parsed.data.name_bengali,
      parsed.data.revelation_place,
      bismillahInt,
      parsed.data.summary_bn,
      parsed.data.summary_en,
      surahNumber
    )
    .run();

  const surah = await c.env.DB.prepare("SELECT * FROM surahs WHERE surah_number = ?")
    .bind(surahNumber)
    .first();

  await refreshSurahOverlayFlag(c.env.DB, surahNumber, { markFullEdits: true });
  await syncSurahOverlayToSupabaseIfEnabled(c, surahNumber);
  await purgeQuranCache(c, surahNumber);
  return c.json({ surah });
});

// POST /api/admin/surahs/:number/sync - Sync or re-import Surah from Quran.com API into D1
adminRoutes.post("/surahs/:number/sync", async (c) => {
  const surahNumber = Number.parseInt(c.req.param("number"), 10);
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
    return c.json({ error: "Invalid Surah number." }, 400);
  }
  const body = await c.req.json().catch(() => ({}));
  const overwrite = Boolean(body?.overwrite);

  const result = await hydrateSurahIntoDb(c.env.DB, surahNumber, { overwrite });
  await Promise.all([
    c.env.DB.prepare("UPDATE surahs SET updated_at = datetime('now') WHERE surah_number = ?")
      .bind(surahNumber)
      .run(),
    refreshSurahSearchEntries(c.env.DB, surahNumber),
    refreshQuranStatsCache(c.env.DB),
    refreshSurahOverlayFlag(c.env.DB, surahNumber, { markFullEdits: true }),
  ]);
  await syncSurahOverlayToSupabaseIfEnabled(c, surahNumber);
  await purgeQuranCache(c, surahNumber);
  return c.json({ surahNumber, overwrite, ...result });
});

// POST /api/admin/ayahs - Create or upsert an Ayah
adminRoutes.post("/ayahs", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createAyahSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid Ayah data." }, 400);
  }

  const d = parsed.data;
  const verseKey = `${d.surah_number}:${d.ayah_number}`;
  const existing = await c.env.DB.prepare("SELECT * FROM ayahs WHERE verse_key = ?")
    .bind(verseKey)
    .first<Ayah>();

  const lockError = await validateEditorialTranslationLock(c.env.DB, existing, d);
  if (lockError) {
    return c.json({ error: lockError }, 403);
  }

  const primaryBn = existing ? (existing.translation_bn ?? "") : (d.translation_bn ?? "");
  const primaryEn = existing ? (existing.translation_en ?? "") : (d.translation_en ?? "");
  const editorialTranslations = (d.translations ?? []).filter((t) =>
    isEditorialTranslationSlug(t.source_slug)
  );

  await c.env.DB.prepare(
    `INSERT INTO ayahs (
       surah_number, ayah_number, verse_key, juz_number, page_number,
       arabic_text, transliteration, transliteration_bn, translation_bn, translation_en,
       tafsir_note_bn, tafsir_note_en
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(verse_key) DO UPDATE SET
       juz_number = excluded.juz_number,
       page_number = excluded.page_number,
       arabic_text = excluded.arabic_text,
       transliteration = excluded.transliteration,
       transliteration_bn = excluded.transliteration_bn,
       tafsir_note_bn = excluded.tafsir_note_bn,
       tafsir_note_en = excluded.tafsir_note_en,
       updated_at = datetime('now')`
  )
    .bind(
      d.surah_number,
      d.ayah_number,
      verseKey,
      d.juz_number,
      d.page_number,
      d.arabic_text,
      d.transliteration,
      d.transliteration_bn,
      primaryBn,
      primaryEn,
      d.tafsir_note_bn,
      d.tafsir_note_en
    )
    .run();

  const savedAyah = await c.env.DB.prepare("SELECT * FROM ayahs WHERE verse_key = ?")
    .bind(verseKey)
    .first<Ayah>();

  if (savedAyah) {
    if (d.words) {
      await replaceAyahWords(c.env.DB, savedAyah, d.words);
    }
    await syncAyahTranslationsInDb(c.env.DB, savedAyah, {
      translations: editorialTranslations,
    });
    await Promise.all([
      c.env.DB.prepare("UPDATE surahs SET updated_at = datetime('now') WHERE surah_number = ?")
        .bind(d.surah_number)
        .run(),
      refreshAyahSearchEntry(c.env.DB, savedAyah.id),
      refreshQuranStatsCache(c.env.DB),
      refreshSurahOverlayFlag(c.env.DB, d.surah_number, {
        markEditedAyahs: true,
        markFullEdits: !existing,
      }),
    ]);
    await syncSurahOverlayToSupabaseIfEnabled(c, d.surah_number);
  }

  await purgeQuranCache(c, d.surah_number);
  return c.json({ ayah: savedAyah ? await loadSingleAyahWithDetails(c.env.DB, savedAyah.id) : null }, 201);
});

async function replaceAyahWords(
  db: D1Database,
  ayah: Pick<Ayah, "id" | "surah_number" | "ayah_number">,
  words: Array<z.infer<typeof wordInputSchema>>
): Promise<boolean> {
  const sorted = [...words].sort((a, b) => a.word_position - b.word_position);
  const { results: existingWords } = await db
    .prepare(
      `SELECT word_position, arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url
       FROM ayah_words
       WHERE ayah_id = ?
       ORDER BY word_position ASC`
    )
    .bind(ayah.id)
    .all<Omit<AyahWord, "id" | "ayah_id" | "surah_number" | "ayah_number">>();

  const unchanged =
    existingWords.length === sorted.length &&
    sorted.every((w, idx) => {
      const ex = existingWords[idx];
      if (!ex) return false;
      return (
        ex.word_position === (w.word_position || idx + 1) &&
        ex.arabic_word === w.arabic_word &&
        (ex.transliteration ?? "") === (w.transliteration ?? "") &&
        (ex.transliteration_bn ?? "") === (w.transliteration_bn ?? "") &&
        (ex.meaning_bn ?? "") === (w.meaning_bn ?? "") &&
        (ex.meaning_en ?? "") === (w.meaning_en ?? "") &&
        (ex.audio_url ?? "") === (w.audio_url ?? "")
      );
    });

  if (unchanged) {
    return false;
  }

  await db.prepare("DELETE FROM ayah_words WHERE ayah_id = ?").bind(ayah.id).run();
  if (sorted.length === 0) return true;

  const stmts = sorted.map((w, idx) =>
    db
      .prepare(
        `INSERT INTO ayah_words (
           ayah_id, surah_number, ayah_number, word_position,
           arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        ayah.id,
        ayah.surah_number,
        ayah.ayah_number,
        w.word_position || idx + 1,
        w.arabic_word,
        w.transliteration ?? "",
        w.transliteration_bn ?? "",
        w.meaning_bn ?? "",
        w.meaning_en ?? "",
        w.audio_url ?? ""
      )
  );

  for (let i = 0; i < stmts.length; i += 50) {
    await db.batch(stmts.slice(i, i + 50));
  }
  return true;
}

const LOCKED_TRANSLATION_ERROR =
  "শুধুমাত্র আমিলুস সালিহাত (বাংলা) এবং Amilus Salihat (English) অনুবাদ এডিট করা যাবে। (Only আমিলুস সালিহাত (বাংলা) [amilus_bn] and Amilus Salihat (English) [amilus_en] translations can be edited.)";

async function validateEditorialTranslationLock(
  db: D1Database,
  existing: Ayah | null,
  input: {
    translation_bn?: string;
    translation_en?: string;
    translations?: Array<{ source_slug: string; translation_text: string }>;
  }
): Promise<string | null> {
  const nonEditorialSubmitted = (input.translations ?? []).filter(
    (t) => !isEditorialTranslationSlug(t.source_slug)
  );

  if (!existing) {
    // Even on brand-new Ayah insertion, disallow non-editorial translations array mutations
    if (nonEditorialSubmitted.length > 0) {
      return LOCKED_TRANSLATION_ERROR;
    }
    return null;
  }

  if (
    input.translation_bn !== undefined &&
    input.translation_bn.trim() !== (existing.translation_bn ?? "").trim()
  ) {
    return LOCKED_TRANSLATION_ERROR;
  }

  if (
    input.translation_en !== undefined &&
    input.translation_en.trim() !== (existing.translation_en ?? "").trim()
  ) {
    return LOCKED_TRANSLATION_ERROR;
  }

  if (nonEditorialSubmitted.length > 0) {
    const existingRowsRes = await db
      .prepare("SELECT source_slug, translation_text FROM ayah_translations WHERE ayah_id = ?")
      .bind(existing.id)
      .all<{ source_slug: string; translation_text: string }>()
      .catch((err) => {
        if (isMissingTableError(err)) {
          return { results: [] as Array<{ source_slug: string; translation_text: string }> };
        }
        throw err;
      });
    const existingBySlug = new Map(
      existingRowsRes.results.map((r) => [normalizeTranslationSlug(r.source_slug), r.translation_text])
    );

    for (const item of nonEditorialSubmitted) {
      const slug = normalizeTranslationSlug(item.source_slug);
      const currentStored =
        existingBySlug.get(slug) ??
        (slug === "taisirul"
          ? existing.translation_bn
          : slug === "saheeh"
          ? existing.translation_en
          : undefined);
      if (currentStored === undefined || currentStored.trim() !== item.translation_text.trim()) {
        return LOCKED_TRANSLATION_ERROR;
      }
    }
  }

  return null;
}

async function syncAyahTranslationsInDb(
  db: D1Database,
  ayah: Pick<Ayah, "id" | "surah_number" | "ayah_number" | "verse_key">,
  input: {
    translations?: Array<{ source_slug: string; translation_text: string }>;
  }
): Promise<{ changedCustom: boolean; changedExternal: boolean }> {
  const [sources, existingRowsRes] = await Promise.all([
    loadActiveTranslationSources(db),
    db
      .prepare("SELECT source_slug, translation_text FROM ayah_translations WHERE ayah_id = ?")
      .bind(ayah.id)
      .all<{ source_slug: string; translation_text: string }>()
      .catch((err) => {
        if (isMissingTableError(err)) {
          return { results: [] as Array<{ source_slug: string; translation_text: string }> };
        }
        throw err;
      }),
  ]);

  const sourceBySlug = new Map(sources.map((s) => [normalizeTranslationSlug(s.slug), s]));
  const existingBySlug = new Map(
    existingRowsRes.results.map((r) => [normalizeTranslationSlug(r.source_slug), r.translation_text])
  );

  const stmts: D1PreparedStatement[] = [];
  const customOverlayRows: CustomTranslationRowInput[] = [];
  let changedCustom = false;

  for (const tr of input.translations ?? []) {
    const slug = normalizeTranslationSlug(tr.source_slug);
    if (!isEditorialTranslationSlug(slug)) continue;

    const src = sourceBySlug.get(slug);
    const language = src?.language ?? (slug === "amilus_bn" ? "bn" : "en");
    const text = tr.translation_text.trim();
    const prevText = existingBySlug.get(slug);

    if (prevText === undefined || prevText.trim() !== text) {
      changedCustom = true;
      customOverlayRows.push({
        ayah_id: ayah.id,
        surah_number: ayah.surah_number,
        ayah_number: ayah.ayah_number,
        verse_key: ayah.verse_key,
        source_slug: slug,
        language,
        translation_text: text,
      });
      stmts.push(
        db
          .prepare(
            `INSERT INTO ayah_translations (ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(ayah_id, source_slug) DO UPDATE SET
               translation_text = excluded.translation_text,
               updated_at = datetime('now')`
          )
          .bind(
            ayah.id,
            ayah.surah_number,
            ayah.ayah_number,
            ayah.verse_key,
            slug,
            language,
            text
          )
      );
    }
  }

  for (let i = 0; i < stmts.length; i += 40) {
    await db.batch(stmts.slice(i, i + 40));
  }

  if (customOverlayRows.length > 0) {
    await upsertCustomTranslationOverlayRows(db, customOverlayRows);
  }

  return { changedCustom, changedExternal: false };
}

async function loadSingleAyahWithDetails(db: D1Database, ayahId: number): Promise<Ayah | null> {
  const [ayah, wordsRes, transRows, sources] = await Promise.all([
    db.prepare("SELECT * FROM ayahs WHERE id = ?").bind(ayahId).first<Ayah>(),
    db
      .prepare("SELECT * FROM ayah_words WHERE ayah_id = ? ORDER BY word_position ASC")
      .bind(ayahId)
      .all<AyahWord>(),
    db
      .prepare(
        `SELECT at.source_slug, at.language, ts.name_bn, ts.name_en,
                ts.author_bn, ts.author_en, at.translation_text
         FROM ayah_translations at
         JOIN translation_sources ts ON ts.slug = at.source_slug
         WHERE at.ayah_id = ? AND ts.is_active = 1 AND TRIM(at.translation_text) <> ''
         ORDER BY ts.language ASC, ts.sort_order ASC`
      )
      .bind(ayahId)
      .all<AyahTranslation>()
      .then((r) => r.results)
      .catch((err) => {
        if (isMissingTableError(err)) return [] as AyahTranslation[];
        throw err;
      }),
    loadActiveTranslationSources(db),
  ]);

  if (!ayah) return null;
  return {
    ...ayah,
    words: wordsRes.results,
    translations: buildFallbackTranslationsForAyah(ayah, transRows, sources),
  };
}

async function performAyahUpdate(
  c: Context<AppEnv>,
  existing: Ayah,
  rawBody: unknown
): Promise<Response> {
  const ayahId = existing.id;
  const parsed = updateAyahSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid Ayah update." }, 400);
  }

  const d = parsed.data;
  if (
    (d.surah_number !== undefined && existing.surah_number !== d.surah_number) ||
    (d.ayah_number !== undefined && existing.ayah_number !== d.ayah_number) ||
    (d.verse_key !== undefined && existing.verse_key !== d.verse_key)
  ) {
    return c.json(
      {
        error: `Ayah ID mismatch: ID ${ayahId} belongs to ${existing.verse_key}, not ${d.verse_key ?? `${d.surah_number}:${d.ayah_number}`}. Please reload the Surah.`,
      },
      409
    );
  }

  const lockError = await validateEditorialTranslationLock(c.env.DB, existing, d);
  if (lockError) {
    return c.json({ error: lockError }, 403);
  }

  const editorialTranslations = (d.translations ?? []).filter((t) =>
    isEditorialTranslationSlug(t.source_slug)
  );

  const scalarChanged =
    existing.arabic_text !== d.arabic_text ||
    (existing.transliteration ?? "") !== d.transliteration ||
    (existing.transliteration_bn ?? "") !== d.transliteration_bn ||
    (existing.tafsir_note_bn ?? "") !== d.tafsir_note_bn ||
    (existing.tafsir_note_en ?? "") !== d.tafsir_note_en;

  if (scalarChanged) {
    await c.env.DB.prepare(
      `UPDATE ayahs SET
         arabic_text = ?,
         transliteration = ?,
         transliteration_bn = ?,
         tafsir_note_bn = ?,
         tafsir_note_en = ?,
         updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(
        d.arabic_text,
        d.transliteration,
        d.transliteration_bn,
        d.tafsir_note_bn,
        d.tafsir_note_en,
        ayahId
      )
      .run();
  }

  const wordsChanged =
    d.words !== undefined ? await replaceAyahWords(c.env.DB, existing, d.words) : false;

  const transDelta = await syncAyahTranslationsInDb(c.env.DB, existing, {
    translations: editorialTranslations,
  });

  if (!scalarChanged && transDelta.changedCustom) {
    await c.env.DB.prepare("UPDATE ayahs SET updated_at = datetime('now') WHERE id = ?")
      .bind(ayahId)
      .run();
  }

  const needFullEdits =
    wordsChanged ||
    existing.arabic_text !== d.arabic_text ||
    (existing.transliteration ?? "") !== d.transliteration ||
    (existing.transliteration_bn ?? "") !== d.transliteration_bn;

  const needEditedAyahFlag =
    scalarChanged ||
    Boolean(d.tafsir_note_bn.trim()) ||
    Boolean(d.tafsir_note_en.trim());

  await Promise.all([
    needFullEdits
      ? c.env.DB.prepare("UPDATE surahs SET updated_at = datetime('now') WHERE surah_number = ?")
          .bind(existing.surah_number)
          .run()
      : Promise.resolve(),
    refreshSurahOverlayFlag(c.env.DB, existing.surah_number, {
      markEditedAyahs: needEditedAyahFlag,
      markFullEdits: needFullEdits,
    }),
    scalarChanged || wordsChanged || transDelta.changedCustom
      ? refreshAyahSearchEntry(c.env.DB, ayahId)
      : Promise.resolve(),
  ]);
  await syncSurahOverlayToSupabaseIfEnabled(c, existing.surah_number);
  await purgeQuranCache(c, existing.surah_number);
  return c.json({ ayah: await loadSingleAyahWithDetails(c.env.DB, ayahId) });
}

// PUT /api/admin/ayahs/by-verse/:verseKey - Verse-key-safe Ayah edit endpoint (prevents static/D1 ID drift)
adminRoutes.put("/ayahs/by-verse/:verseKey", async (c) => {
  const verseKey = decodeURIComponent(c.req.param("verseKey")).trim();
  const existing = await c.env.DB.prepare("SELECT * FROM ayahs WHERE verse_key = ?")
    .bind(verseKey)
    .first<Ayah>();

  if (!existing) {
    return c.json({ error: "Ayah not found." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  return performAyahUpdate(c, existing, body);
});

// PUT /api/admin/ayahs/:id - Live edit an Ayah, its editorial translations (আমিলুস সালিহাত), and Word-by-Word meanings
adminRoutes.put("/ayahs/:id", async (c) => {
  const ayahId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(ayahId) || ayahId <= 0) {
    return c.json({ error: "Invalid Ayah ID." }, 400);
  }

  const existing = await c.env.DB.prepare("SELECT * FROM ayahs WHERE id = ?")
    .bind(ayahId)
    .first<Ayah>();

  if (!existing) {
    return c.json({ error: "Ayah not found." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  return performAyahUpdate(c, existing, body);
});

// DELETE /api/admin/ayahs/:id - Remove an Ayah
adminRoutes.delete("/ayahs/:id", async (c) => {
  const ayahId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(ayahId) || ayahId <= 0) {
    return c.json({ error: "Invalid Ayah ID." }, 400);
  }
  const row = await c.env.DB.prepare("SELECT surah_number FROM ayahs WHERE id = ?")
    .bind(ayahId)
    .first<{ surah_number: number }>();
  await c.env.DB.prepare("DELETE FROM ayahs WHERE id = ?").bind(ayahId).run();
  await c.env.DB
    .prepare("DELETE FROM quran_custom_translations WHERE ayah_id = ?")
    .bind(ayahId)
    .run()
    .catch(() => {});
  const delFts = await c.env.DB.prepare("DELETE FROM ayah_search_fts WHERE rowid = ?")
    .bind(ayahId)
    .run()
    .catch(() => null);
  if (!delFts?.meta?.changes) {
    await c.env.DB.prepare("DELETE FROM ayah_search_fts WHERE ayah_id = ?").bind(ayahId).run().catch(() => {});
  }
  if (row?.surah_number) {
    await Promise.all([
      c.env.DB.prepare("UPDATE surahs SET updated_at = datetime('now') WHERE surah_number = ?")
        .bind(row.surah_number)
        .run(),
      refreshSurahOverlayFlag(c.env.DB, row.surah_number, { recomputeFromTables: true }),
    ]);
  }
  await refreshQuranStatsCache(c.env.DB);
  if (row?.surah_number) {
    await syncSurahOverlayToSupabaseIfEnabled(c, row.surah_number);
  }
  await purgeQuranCache(c, row?.surah_number);
  return c.json({ ok: true });
});

// PUT /api/admin/words/:id - Quick single word-by-word update
adminRoutes.put("/words/:id", async (c) => {
  const wordId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(wordId) || wordId <= 0) {
    return c.json({ error: "Invalid Word ID." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = wordInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid Word input." }, 400);
  }

  const w = parsed.data;
  await c.env.DB.prepare(
    `UPDATE ayah_words SET
       arabic_word = ?,
       transliteration = ?,
       transliteration_bn = ?,
       meaning_bn = ?,
       meaning_en = ?,
       audio_url = ?,
       updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      w.arabic_word,
      w.transliteration,
      w.transliteration_bn,
      w.meaning_bn,
      w.meaning_en,
      w.audio_url,
      wordId
    )
    .run();

  const word = await c.env.DB.prepare("SELECT * FROM ayah_words WHERE id = ?")
    .bind(wordId)
    .first<AyahWord>();

  if (word) {
    await Promise.all([
      c.env.DB.prepare("UPDATE surahs SET updated_at = datetime('now') WHERE surah_number = ?")
        .bind(word.surah_number)
        .run(),
      refreshSurahOverlayFlag(c.env.DB, word.surah_number, { markFullEdits: true }),
      refreshAyahSearchEntry(c.env.DB, word.ayah_id),
    ]);
    await syncSurahOverlayToSupabaseIfEnabled(c, word.surah_number);
  }
  await purgeQuranCache(c, word?.surah_number);
  return c.json({ word });
});

// Articles Admin CRUD
adminRoutes.get("/articles", async (c) => {
  const db = getCommunityDb(c);
  const [articles, taxonomies] = await Promise.all([
    db.all<Article>("SELECT * FROM articles ORDER BY updated_at DESC, id DESC"),
    listArticleTaxonomies(db),
  ]);
  return c.json({
    articles: articles.map((a) => normalizeArticleRecord(a)),
    categories: taxonomies.categories,
    tags: taxonomies.tags,
  });
});

adminRoutes.post("/articles", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = articleSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid article input." }, 400);
  }

  const d = parsed.data;
  const titleBn = d.title_bn;
  const title = d.title || titleBn;
  const category = d.category || "Quranic Reflections";
  const parsedTags = parseArticleTags(d.tags);
  const serializedTags = serializeArticleTags(parsedTags);
  const authorName = d.author_name || "আমিলুস সালিহাত সম্পাদকীয়";
  let slug = d.slug ? toSlug(d.slug) : toSlug(title);
  const db = getCommunityDb(c);

  // Ensure slug uniqueness
  const existingSlug = await db.first("SELECT id FROM articles WHERE slug = ?", [slug]);
  if (existingSlug) {
    slug = `${slug}-${Date.now().toString(36)}`;
  }

  const cleanContent = cleanArticleBody(d.content);
  const finalExcerpt = d.excerpt || buildAutoExcerpt(cleanContent);
  const readingTime = d.reading_time_minutes ?? estimateReadingMinutes(cleanContent);
  const nowIso = db.now();
  const publishedAt = d.is_published ? nowIso : null;

  try {
    const newId = await db.insertReturningId(
      `INSERT INTO articles (
         slug, title, title_bn, excerpt, content, category, tags, cover_image,
         author_name, reading_time_minutes, is_published, published_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        slug,
        title,
        titleBn,
        finalExcerpt,
        cleanContent,
        category,
        serializedTags,
        d.cover_image,
        authorName,
        readingTime,
        d.is_published ? 1 : 0,
        publishedAt,
        nowIso,
        nowIso,
      ]
    );

    await upsertArticleTaxonomies(db, category, parsedTags);
    const article = await db.first<Article>("SELECT * FROM articles WHERE id = ?", [newId]);
    const normalized = article ? normalizeArticleRecord(article) : null;

    await purgeArticlesCache(c, article?.slug);
    scheduleArticleTranslationWarmup(c, normalized);
    return c.json({ article: normalized }, 201);
  } catch (err) {
    if (isD1QuotaError(err)) {
      return c.json(
        {
          error:
            "ডাটাবেজ দৈনিক রাইট সীমা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর বা ০৬:০০ (00:00 UTC)-র পর আবার চেষ্টা করুন।",
        },
        503
      );
    }
    throw err;
  }
});

adminRoutes.put("/articles/:id", async (c) => {
  const articleId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return c.json({ error: "Invalid Article ID." }, 400);
  }

  const db = getCommunityDb(c);
  const existing = await db.first<Article>("SELECT * FROM articles WHERE id = ?", [articleId]);
  if (!existing) {
    return c.json({ error: "Article not found." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = articleSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid article input." }, 400);
  }

  const d = parsed.data;
  const titleBn = d.title_bn;
  const title = d.title || titleBn || existing.title;
  const category = d.category || "Quranic Reflections";
  const parsedTags = parseArticleTags(d.tags);
  const serializedTags = serializeArticleTags(parsedTags);
  const authorName = d.author_name || "আমিলুস সালিহাত সম্পাদকীয়";
  let nextSlug = d.slug ? toSlug(d.slug) : existing.slug;
  if (nextSlug !== existing.slug) {
    const slugConflict = await db.first("SELECT id FROM articles WHERE slug = ? AND id != ?", [
      nextSlug,
      articleId,
    ]);
    if (slugConflict) {
      nextSlug = `${nextSlug}-${articleId}`;
    }
  }

  const cleanContent = cleanArticleBody(d.content);
  const finalExcerpt = d.excerpt || buildAutoExcerpt(cleanContent);
  const readingTime = d.reading_time_minutes ?? estimateReadingMinutes(cleanContent);
  const isPublishedInt = d.is_published ? 1 : 0;
  const nowIso = db.now();
  const publishedAt =
    isPublishedInt === 1 ? existing.published_at || nowIso : existing.published_at;

  try {
    await db.run(
      `UPDATE articles SET
         slug = ?,
         title = ?,
         title_bn = ?,
         excerpt = ?,
         content = ?,
         category = ?,
         tags = ?,
         cover_image = ?,
         author_name = ?,
         reading_time_minutes = ?,
         is_published = ?,
         published_at = ?,
         updated_at = ?
       WHERE id = ?`,
      [
        nextSlug,
        title,
        titleBn,
        finalExcerpt,
        cleanContent,
        category,
        serializedTags,
        d.cover_image,
        authorName,
        readingTime,
        isPublishedInt,
        publishedAt,
        nowIso,
        articleId,
      ]
    );

    await upsertArticleTaxonomies(db, category, parsedTags);
    const article = await db.first<Article>("SELECT * FROM articles WHERE id = ?", [articleId]);
    const normalized = article ? normalizeArticleRecord(article) : null;

    await purgeArticlesCache(c, existing.slug);
    if (nextSlug !== existing.slug) {
      await purgeArticlesCache(c, nextSlug);
    }
    scheduleArticleTranslationWarmup(c, normalized);
    return c.json({ article: normalized });
  } catch (err) {
    if (isD1QuotaError(err)) {
      return c.json(
        {
          error:
            "ডাটাবেজ দৈনিক রাইট সীমা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে ০৬:০০ (00:00 UTC)-র পর আবার চেষ্টা করুন।",
        },
        503
      );
    }
    throw err;
  }
});

adminRoutes.patch("/articles/:id/publish", async (c) => {
  const articleId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return c.json({ error: "Invalid Article ID." }, 400);
  }

  const body = await c.req.json().catch(() => ({}));
  const isPublished = Boolean(body?.is_published);
  const db = getCommunityDb(c);
  const nowIso = db.now();

  await db.run(
    `UPDATE articles SET
       is_published = ?,
       published_at = CASE WHEN ? = 1 AND published_at IS NULL THEN ? ELSE published_at END,
       updated_at = ?
     WHERE id = ?`,
    [isPublished ? 1 : 0, isPublished ? 1 : 0, nowIso, nowIso, articleId]
  );

  const article = await db.first<Article>("SELECT * FROM articles WHERE id = ?", [articleId]);

  if (!article) {
    return c.json({ error: "Article not found." }, 404);
  }

  const normalized = normalizeArticleRecord(article);
  await purgeArticlesCache(c, article.slug);
  scheduleArticleTranslationWarmup(c, normalized);
  return c.json({ article: normalized });
});

adminRoutes.delete("/articles/:id", async (c) => {
  const articleId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return c.json({ error: "Invalid Article ID." }, 400);
  }
  const db = getCommunityDb(c);
  const existing = await db.first<{ slug: string }>("SELECT slug FROM articles WHERE id = ?", [
    articleId,
  ]);
  await db.run("DELETE FROM articles WHERE id = ?", [articleId]);
  await purgeArticlesCache(c, existing?.slug);
  return c.json({ ok: true });
});

// Subscribers & Members Admin Views
adminRoutes.get("/subscribers", async (c) => {
  const db = getCommunityDb(c);
  const subscribers = await db.all<Subscriber>(
    "SELECT * FROM subscribers ORDER BY created_at DESC LIMIT 500"
  );
  return c.json({ subscribers });
});

adminRoutes.get("/members", async (c) => {
  const db = getCommunityDb(c);
  const members = await db
    .all<MemberProfile>(
      `SELECT id, email, full_name, role, membership_tier, membership_status,
              billing_provider, bio, preferred_reading_mode,
              auth_provider, avatar_url, email_verified,
              last_login_at, created_at
       FROM members
       ORDER BY created_at DESC
       LIMIT 500`
    )
    .catch(() =>
      db.all<MemberProfile>(
        `SELECT id, email, full_name, role, membership_tier, membership_status,
                billing_provider, bio, preferred_reading_mode, last_login_at, created_at
         FROM members
         ORDER BY created_at DESC
         LIMIT 500`
      )
    );
  return c.json({ members });
});

adminRoutes.post("/members/:id/reset-link", async (c) => {
  const memberId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(memberId) || memberId <= 0) {
    return c.json({ error: "Invalid Member ID." }, 400);
  }

  const db = getCommunityDb(c);
  const member = await db.first<{ id: number; email: string; membership_status: string }>(
    "SELECT id, email, membership_status FROM members WHERE id = ? LIMIT 1",
    [memberId]
  );
  if (!member) {
    return c.json({ error: "Member not found." }, 404);
  }
  if (member.membership_status === "suspended") {
    return c.json({ error: "Cannot issue a reset link for a suspended account." }, 403);
  }

  const { rawToken, expiresAt } = await issuePasswordResetToken(db, {
    memberId: member.id,
    email: member.email,
    ttlMinutes: PASSWORD_RESET_TTL_MINUTES,
  });

  const baseUrl = resolveCanonicalBaseUrl(c);
  const resetUrl = `${baseUrl}/get-involved?auth=reset&token=${encodeURIComponent(rawToken)}`;
  return c.json({
    resetUrl,
    expiresAt,
    email: member.email,
    expiresMinutes: PASSWORD_RESET_TTL_MINUTES,
  });
});

adminRoutes.patch("/members/:id", async (c) => {
  const memberId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(memberId) || memberId <= 0) {
    return c.json({ error: "Invalid Member ID." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    membership_tier: z.enum(["free", "supporter", "patron"]).optional(),
    membership_status: z.enum(["active", "pending", "cancelled", "suspended"]).optional(),
    role: z.enum(["member", "admin"]).optional(),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid member update." }, 400);
  }

  const db = getCommunityDb(c);
  const updates: string[] = [];
  const params: Array<string | number> = [];
  if (parsed.data.membership_tier) {
    updates.push("membership_tier = ?");
    params.push(parsed.data.membership_tier);
  }
  if (parsed.data.membership_status) {
    updates.push("membership_status = ?");
    params.push(parsed.data.membership_status);
  }
  if (parsed.data.role) {
    updates.push("role = ?");
    params.push(parsed.data.role);
  }

  if (updates.length > 0) {
    updates.push("updated_at = ?");
    params.push(db.now());
    params.push(memberId);
    await db.run(`UPDATE members SET ${updates.join(", ")} WHERE id = ?`, params);
  }

  const member = await db
    .first<MemberProfile>(
      `SELECT id, email, full_name, role, membership_tier, membership_status,
              billing_provider, bio, preferred_reading_mode,
              auth_provider, avatar_url, email_verified,
              last_login_at, created_at
       FROM members WHERE id = ?`,
      [memberId]
    )
    .catch(() =>
      db.first<MemberProfile>(
        `SELECT id, email, full_name, role, membership_tier, membership_status,
                billing_provider, bio, preferred_reading_mode, last_login_at, created_at
         FROM members WHERE id = ?`,
        [memberId]
      )
    );

  return c.json({ member });
});

// ==================== Donation Funds, Activities, Donations & Volunteers ====================

const fundSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens.")
    .optional(),
  title_bn: z.string().trim().min(2).max(200),
  title_en: z.string().trim().min(2).max(200),
  description_bn: z.string().trim().min(5).max(800),
  description_en: z.string().trim().max(800).optional().default(""),
  quran_ref: z.string().trim().min(2).max(40),
  quran_ayah_ar: z.string().trim().max(600).optional().default(""),
  quran_ayah_bn: z.string().trim().max(600).optional().default(""),
  category: z
    .enum(["education", "welfare", "dawah", "zakat", "emergency", "general"])
    .optional()
    .default("welfare"),
  target_amount: z.coerce.number().int().min(0).optional().default(1000000),
  raised_amount: z.coerce.number().int().min(0).optional(),
  is_featured: z.boolean().optional().default(true),
  is_active: z.boolean().optional().default(true),
  sort_order: z.coerce.number().int().min(0).optional().default(10),
});

const activitySchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  title_bn: z.string().trim().min(2).max(200),
  title_en: z.string().trim().min(2).max(200),
  pillar: z.enum(["education", "service", "dawah"]),
  summary_bn: z.string().trim().min(5).max(600),
  details_bn: z.string().trim().max(2000).optional().default(""),
  quran_ref: z.string().trim().min(2).max(40),
  quran_verse_bn: z.string().trim().max(600).optional().default(""),
  beneficiary_count: z.coerce.number().int().min(0).optional().default(0),
  location_bn: z.string().trim().max(160).optional().default("সারা বাংলাদেশ"),
  status: z.enum(["ongoing", "upcoming", "completed"]).optional().default("ongoing"),
  fund_slug: z.string().trim().max(120).optional().default("general"),
  is_featured: z.boolean().optional().default(true),
  sort_order: z.coerce.number().int().min(0).optional().default(10),
});

adminRoutes.get("/funds", async (c) => {
  const db = getCommunityDb(c);
  const funds = await db.all<DonationFund>(
    "SELECT * FROM donation_funds ORDER BY sort_order ASC, id ASC"
  );
  return c.json({ funds });
});

adminRoutes.post("/funds", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = fundSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid fund data." }, 400);
  }
  const d = parsed.data;
  const db = getCommunityDb(c);
  let slug = d.slug || toSlug(d.title_en);
  const existing = await db.first("SELECT id FROM donation_funds WHERE slug = ?", [slug]);
  if (existing) {
    slug = `${slug}-${Date.now().toString(36)}`;
  }
  const nowIso = db.now();

  const newId = await db.insertReturningId(
    `INSERT INTO donation_funds (
       slug, title_bn, title_en, description_bn, description_en,
       quran_ref, quran_ayah_ar, quran_ayah_bn, category,
       target_amount, raised_amount, is_featured, is_active, sort_order, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      slug,
      d.title_bn,
      d.title_en,
      d.description_bn,
      d.description_en,
      d.quran_ref,
      d.quran_ayah_ar,
      d.quran_ayah_bn,
      d.category,
      d.target_amount,
      d.raised_amount ?? 0,
      d.is_featured ? 1 : 0,
      d.is_active ? 1 : 0,
      d.sort_order,
      nowIso,
      nowIso,
    ]
  );

  const fund = await db.first<DonationFund>("SELECT * FROM donation_funds WHERE id = ?", [newId]);

  await purgeWelfareCache(c, fund?.slug);
  return c.json({ fund }, 201);
});

adminRoutes.put("/funds/:id", async (c) => {
  const fundId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(fundId) || fundId <= 0) {
    return c.json({ error: "Invalid Fund ID." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = fundSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid fund data." }, 400);
  }
  const d = parsed.data;
  const db = getCommunityDb(c);

  await db.run(
    `UPDATE donation_funds SET
       title_bn = ?,
       title_en = ?,
       description_bn = ?,
       description_en = ?,
       quran_ref = ?,
       quran_ayah_ar = ?,
       quran_ayah_bn = ?,
       category = ?,
       target_amount = ?,
       raised_amount = COALESCE(?, raised_amount),
       is_featured = ?,
       is_active = ?,
       sort_order = ?,
       updated_at = ?
     WHERE id = ?`,
    [
      d.title_bn,
      d.title_en,
      d.description_bn,
      d.description_en,
      d.quran_ref,
      d.quran_ayah_ar,
      d.quran_ayah_bn,
      d.category,
      d.target_amount,
      d.raised_amount ?? null,
      d.is_featured ? 1 : 0,
      d.is_active ? 1 : 0,
      d.sort_order,
      db.now(),
      fundId,
    ]
  );

  const fund = await db.first<DonationFund>("SELECT * FROM donation_funds WHERE id = ?", [fundId]);
  if (!fund) {
    return c.json({ error: "Fund not found." }, 404);
  }
  await purgeWelfareCache(c, fund.slug);
  return c.json({ fund });
});

adminRoutes.get("/activities", async (c) => {
  const db = getCommunityDb(c);
  const activities = await db.all<SocialActivity>(
    "SELECT * FROM social_activities ORDER BY sort_order ASC, id ASC"
  );
  return c.json({ activities });
});

adminRoutes.post("/activities", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = activitySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid activity data." }, 400);
  }
  const d = parsed.data;
  const db = getCommunityDb(c);
  let slug = d.slug || toSlug(d.title_en);
  const existing = await db.first("SELECT id FROM social_activities WHERE slug = ?", [slug]);
  if (existing) {
    slug = `${slug}-${Date.now().toString(36)}`;
  }
  const nowIso = db.now();

  const newId = await db.insertReturningId(
    `INSERT INTO social_activities (
       slug, title_bn, title_en, pillar, summary_bn, details_bn,
       quran_ref, quran_verse_bn, beneficiary_count, location_bn,
       status, fund_slug, is_featured, sort_order, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      slug,
      d.title_bn,
      d.title_en,
      d.pillar,
      d.summary_bn,
      d.details_bn,
      d.quran_ref,
      d.quran_verse_bn,
      d.beneficiary_count,
      d.location_bn,
      d.status,
      d.fund_slug,
      d.is_featured ? 1 : 0,
      d.sort_order,
      nowIso,
      nowIso,
    ]
  );

  const activity = await db.first<SocialActivity>(
    "SELECT * FROM social_activities WHERE id = ?",
    [newId]
  );
  await purgeWelfareCache(c, activity?.fund_slug);
  return c.json({ activity }, 201);
});

adminRoutes.put("/activities/:id", async (c) => {
  const activityId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(activityId) || activityId <= 0) {
    return c.json({ error: "Invalid Activity ID." }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = activitySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid activity data." }, 400);
  }
  const d = parsed.data;
  const db = getCommunityDb(c);

  await db.run(
    `UPDATE social_activities SET
       title_bn = ?,
       title_en = ?,
       pillar = ?,
       summary_bn = ?,
       details_bn = ?,
       quran_ref = ?,
       quran_verse_bn = ?,
       beneficiary_count = ?,
       location_bn = ?,
       status = ?,
       fund_slug = ?,
       is_featured = ?,
       sort_order = ?,
       updated_at = ?
     WHERE id = ?`,
    [
      d.title_bn,
      d.title_en,
      d.pillar,
      d.summary_bn,
      d.details_bn,
      d.quran_ref,
      d.quran_verse_bn,
      d.beneficiary_count,
      d.location_bn,
      d.status,
      d.fund_slug,
      d.is_featured ? 1 : 0,
      d.sort_order,
      db.now(),
      activityId,
    ]
  );

  const activity = await db.first<SocialActivity>(
    "SELECT * FROM social_activities WHERE id = ?",
    [activityId]
  );
  if (!activity) {
    return c.json({ error: "Activity not found." }, 404);
  }
  await purgeWelfareCache(c, activity.fund_slug);
  return c.json({ activity });
});

adminRoutes.delete("/activities/:id", async (c) => {
  const activityId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(activityId) || activityId <= 0) {
    return c.json({ error: "Invalid Activity ID." }, 400);
  }
  const db = getCommunityDb(c);
  await db.run("DELETE FROM social_activities WHERE id = ?", [activityId]);
  await purgeWelfareCache(c);
  return c.json({ ok: true });
});

adminRoutes.get("/donations", async (c) => {
  const db = getCommunityDb(c);
  const donations = await db.all<DonationRecord>(
    "SELECT * FROM donations ORDER BY created_at DESC, id DESC LIMIT 500"
  );
  return c.json({ donations });
});

adminRoutes.patch("/donations/:id", async (c) => {
  const donationId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(donationId) || donationId <= 0) {
    return c.json({ error: "Invalid Donation ID." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = z
    .object({
      payment_status: z.enum(["pending", "verified", "rejected"]),
    })
    .safeParse(body);

  if (!parsed.success) {
    return c.json({ error: "Invalid donation status." }, 400);
  }

  const db = getCommunityDb(c);
  const existing = await db.first<{
    id: number;
    fund_id: number;
    amount: number;
    payment_status: string;
  }>("SELECT id, fund_id, amount, payment_status FROM donations WHERE id = ?", [donationId]);

  if (!existing) {
    return c.json({ error: "Donation record not found." }, 404);
  }

  const nowIso = db.now();
  const nextStatus = parsed.data.payment_status;
  if (nextStatus === "verified") {
    const res = await db.run(
      `UPDATE donations
       SET payment_status = 'verified', updated_at = ?
       WHERE id = ? AND payment_status != 'verified'`,
      [nowIso, donationId]
    );

    if (res.changes === 1) {
      await db.run(
        `UPDATE donation_funds
         SET raised_amount = raised_amount + ?, updated_at = ?
         WHERE id = ?`,
        [existing.amount, nowIso, existing.fund_id]
      );
    }
  } else {
    const res = await db.run(
      `UPDATE donations
       SET payment_status = ?, updated_at = ?
       WHERE id = ? AND payment_status = 'verified'`,
      [nextStatus, nowIso, donationId]
    );

    if (res.changes === 1) {
      await db.run(
        `UPDATE donation_funds
         SET raised_amount = ${db.maxExpr("0", "raised_amount - ?")}, updated_at = ?
         WHERE id = ?`,
        [existing.amount, nowIso, existing.fund_id]
      );
    } else {
      await db.run(
        `UPDATE donations
         SET payment_status = ?, updated_at = ?
         WHERE id = ?`,
        [nextStatus, nowIso, donationId]
      );
    }
  }

  const donation = await db.first<DonationRecord>("SELECT * FROM donations WHERE id = ?", [
    donationId,
  ]);

  await purgeWelfareCache(c);
  return c.json({ donation });
});

adminRoutes.get("/volunteers", async (c) => {
  const db = getCommunityDb(c);
  const volunteers = await db.all<VolunteerApplication>(
    "SELECT * FROM volunteers ORDER BY created_at DESC, id DESC LIMIT 500"
  );
  return c.json({ volunteers });
});

adminRoutes.patch("/volunteers/:id", async (c) => {
  const volunteerId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(volunteerId) || volunteerId <= 0) {
    return c.json({ error: "Invalid Volunteer ID." }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = z
    .object({
      status: z.enum(["pending", "approved", "active"]),
    })
    .safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid volunteer status." }, 400);
  }

  const db = getCommunityDb(c);
  await db.run("UPDATE volunteers SET status = ?, updated_at = ? WHERE id = ?", [
    parsed.data.status,
    db.now(),
    volunteerId,
  ]);

  const volunteer = await db.first<VolunteerApplication>(
    "SELECT * FROM volunteers WHERE id = ?",
    [volunteerId]
  );

  if (!volunteer) {
    return c.json({ error: "Volunteer application not found." }, 404);
  }

  return c.json({ volunteer });
});

adminRoutes.get("/comments", async (c) => {
  const db = getCommunityDb(c);
  const comments = await runWithCommentsTable(db, () =>
    db.all(
      `SELECT c.id, c.article_id, c.author_name, c.author_email, c.member_id,
              c.body, c.status, c.created_at,
              a.slug AS article_slug, a.title AS article_title, a.title_bn AS article_title_bn
       FROM article_comments c
       LEFT JOIN articles a ON a.id = c.article_id
       ORDER BY c.created_at DESC, c.id DESC
       LIMIT 100`
    )
  );

  return c.json({ comments });
});

adminRoutes.delete("/comments/:id", async (c) => {
  const commentId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return c.json({ error: "Invalid Comment ID." }, 400);
  }
  const db = getCommunityDb(c);
  await runWithCommentsTable(db, () =>
    db.run("DELETE FROM article_comments WHERE id = ?", [commentId])
  );
  return c.json({ ok: true });
});

// ==================== Article Taxonomies (Categories & Tags) ====================

adminRoutes.get("/taxonomies", async (c) => {
  const db = getCommunityDb(c);
  const taxonomies = await listArticleTaxonomies(db);
  return c.json(taxonomies);
});

adminRoutes.post("/taxonomies", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = z
    .object({
      kind: z.enum(["category", "tag"]),
      name: z.string().trim().min(1, "নাম ফাঁকা রাখা যাবে না।").max(80),
    })
    .safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid category or tag." }, 400);
  }

  const db = getCommunityDb(c);
  const created = await createArticleTaxonomyItem(db, parsed.data.kind, parsed.data.name);
  const taxonomies = await listArticleTaxonomies(db);
  return c.json({ ok: true, created, ...taxonomies }, 201);
});

adminRoutes.put("/taxonomies", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = z
    .object({
      kind: z.enum(["category", "tag"]),
      oldName: z.string().trim().min(1, "পূর্বের নাম প্রয়োজন।").max(80),
      newName: z.string().trim().min(1, "নতুন নাম ফাঁকা রাখা যাবে না।").max(80),
    })
    .safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid taxonomy update payload." }, 400);
  }

  const db = getCommunityDb(c);
  const renamed = await renameArticleTaxonomyItem(
    db,
    parsed.data.kind,
    parsed.data.oldName,
    parsed.data.newName
  );
  await purgeArticlesCache(c);
  const taxonomies = await listArticleTaxonomies(db);
  return c.json({ ok: true, renamed, oldName: parsed.data.oldName, ...taxonomies });
});

adminRoutes.delete("/taxonomies", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = z
    .object({
      kind: z.enum(["category", "tag"]),
      name: z.string().trim().min(1).max(80),
    })
    .safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid taxonomy delete payload." }, 400);
  }
  const db = getCommunityDb(c);
  await deleteArticleTaxonomyItem(db, parsed.data.kind, parsed.data.name);
  await purgeArticlesCache(c);
  const taxonomies = await listArticleTaxonomies(db);
  return c.json({ ok: true, ...taxonomies });
});

// ==================== Site Settings: Editable Footer Social Media Links ====================

const socialLinksSchema = z.object({
  facebook_url: z.string().trim().max(300).optional().default(""),
  youtube_url: z.string().trim().max(300).optional().default(""),
  whatsapp_url: z.string().trim().max(300).optional().default(""),
  telegram_url: z.string().trim().max(300).optional().default(""),
  email: z.string().trim().max(200).optional().default(""),
});

adminRoutes.get("/site-settings/social-links", async (c) => {
  const db = getCommunityDb(c);
  const socialLinks = await loadSocialLinks(db);
  return c.json({ socialLinks });
});

adminRoutes.put("/site-settings/social-links", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = socialLinksSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid social links." }, 400);
  }

  const db = getCommunityDb(c);
  const socialLinks = await saveSocialLinks(db, parsed.data);
  await purgeEdgeCache(
    c,
    ["/api/site-settings/social-links", "/api/site-settings/public", "/api/home"],
    ["/api/site-settings", "/api/home"]
  );
  return c.json({ ok: true, socialLinks });
});

// ==================== Site Settings: Page Texts & Buttons Copy Editor ====================

const pageCopySchema = z.object({
  pageCopy: z.record(
    z.string(),
    z.record(
      z.string(),
      z.object({
        bn: z.string().max(1500).optional(),
        en: z.string().max(1500).optional(),
      })
    )
  ),
});

adminRoutes.get("/site-settings/page-copy", async (c) => {
  const db = getCommunityDb(c);
  const pageCopy = await loadPageCopy(db);
  return c.json({ pageCopy });
});

adminRoutes.put("/site-settings/page-copy", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = pageCopySchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid page copy payload." },
      400
    );
  }

  const db = getCommunityDb(c);
  const pageCopy = await savePageCopy(db, sanitizePageCopySettings(parsed.data.pageCopy));
  await purgeEdgeCache(
    c,
    ["/api/site-settings/page-copy", "/api/site-settings/public", "/api/home"],
    ["/api/site-settings", "/api/home"]
  );
  return c.json({ ok: true, pageCopy });
});
