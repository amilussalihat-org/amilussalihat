import type { Context } from "hono";
import type { AyahWord, Surah, TranslationSource } from "../../shared/types";
import { mergeSurahWithOverlay, type StaticSurahBundle } from "../../shared/quran-overlay";
import {
  expandSearchTokenVariants,
  foldLatinSearchDiacritics,
  normalizeBengaliAndUnicodeSearch,
  tokenizeNonArabicAyahQuery,
} from "../../shared/quran-search";
import type { AppEnv } from "./auth";
import { isD1QuotaError } from "./comments";
import {
  getCommunityDb,
  type HybridDb,
  isHybridPostgresEnabled,
  isPgAvailabilityError,
  isPgCircuitOpen,
  markPgUnhealthy,
  openHyperdrivePostgresDirect,
} from "./hybrid-db";
import {
  type AyahFtsSourceRow,
  AYAH_FTS_SOURCE_SELECT,
  buildAyahFtsSearchText,
  isMissingTableError,
  loadActiveTranslationSources,
  loadCustomTranslationsByVerseKeys,
  loadOverlayFlagsMap,
  loadQuranStats,
  loadSurahOverlayFromD1,
  type QuranStatsSnapshot,
  STATIC_SURAH_CUTOFF,
  type SurahOverlayFlagRow,
  type SurahOverlayPayload,
} from "./quran-hydrator";
import { SUPABASE_SCHEMA_STATEMENTS } from "./supabase-schema";

export interface EditedAyahOverlayRow {
  id: number;
  ayah_number: number;
  arabic_text: string;
  transliteration: string;
  transliteration_bn: string;
  translation_bn: string;
  translation_en: string;
  tafsir_note_bn: string;
  tafsir_note_en: string;
  updated_at?: string;
}

export interface NotificationTransRow {
  surah_number: number;
  ayah_number: number;
  verse_key: string;
  source_slug: string;
  language: string;
  translation_text: string;
  updated_at: string;
}

export interface NotificationAyahRow {
  surah_number: number;
  ayah_number: number;
  verse_key: string;
  translation_bn: string;
  translation_en: string;
  tafsir_note_bn: string;
  tafsir_note_en: string;
  updated_at: string;
}

interface OverlayMetaRow extends QuranStatsSnapshot {
  synced_at: string;
}

const PG_META_VERIFY_TTL_MS = 6 * 60 * 60 * 1000;
const PG_ISOLATE_CACHE_TTL_MS = 60 * 60 * 1000;
const PG_SEARCH_VERIFY_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_STATIC_MEMO_BYTES = 600_000;
const staticAssetMemo = new Map<string, { data: unknown; expiresAt: number }>();

/**
 * Fetches immutable static JSON assets from Worker ASSETS with bounded per-isolate memory LRU.
 */
export async function fetchWorkerAssetJson<T>(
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

export async function getStaticSurahIndex(
  c: Context<AppEnv>
): Promise<Array<Surah & { loaded_ayahs?: number }> | null> {
  const bundle = await fetchWorkerAssetJson<{
    surahs?: Array<Surah & { loaded_ayahs?: number }>;
  }>(c, "/data/surahs/index.json", true);
  return Array.isArray(bundle?.surahs) ? bundle.surahs : null;
}

let pgOverlayMetaVerifiedAt = 0;
let pgOverlayInitPromise: Promise<boolean> | null = null;
let pgSearchVerifiedAt = 0;
let pgSearchSeedPromise: Promise<void> | null = null;
let pgIsolateSources: { sources: TranslationSource[]; expiresAt: number } | null = null;
let pgIsolateFlags: { flags: Map<number, SurahOverlayFlagRow>; expiresAt: number } | null = null;
let pgIsolateStats: { stats: QuranStatsSnapshot; expiresAt: number } | null = null;
let pgIsolateEditedSurahs: { surahs: Map<number, Surah>; expiresAt: number } | null = null;

export function clearPostgresOverlayIsolateCache(): void {
  pgOverlayMetaVerifiedAt = 0;
  pgSearchVerifiedAt = 0;
  pgIsolateSources = null;
  pgIsolateFlags = null;
  pgIsolateStats = null;
  pgIsolateEditedSurahs = null;
}

function isPgMissingTableError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err ?? "").toLowerCase();
  return msg.includes("does not exist") || msg.includes("42p01") || msg.includes("no such table");
}

async function readD1Safe<T>(
  d1: D1Database,
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  try {
    const res = await d1.prepare(sql).bind(...params).all<T>();
    return res.results;
  } catch (err) {
    if (isMissingTableError(err)) return [];
    throw err;
  }
}

async function batchUpsertPostgres(
  pgDb: HybridDb,
  insertPrefix: string,
  conflictSuffix: string,
  colsPerRow: number,
  rows: Array<Array<string | number | null>>,
  chunkSize = 35
): Promise<void> {
  if (rows.length === 0) return;
  const rowPlaceholder = `(${Array(colsPerRow).fill("?").join(", ")})`;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize);
    const valuesSql = slice.map(() => rowPlaceholder).join(", ");
    const params: Array<string | number | null> = [];
    for (const r of slice) {
      for (const val of r) {
        params.push(val === undefined ? null : val);
      }
    }
    await pgDb.run(`${insertPrefix} VALUES ${valuesSql} ${conflictSuffix}`, params);
  }
}

async function fetchEditedAyahsFromD1(
  d1: D1Database,
  surahNumber?: number,
  limit = 0
): Promise<
  Array<
    EditedAyahOverlayRow & {
      surah_number: number;
      verse_key: string;
      updated_at: string;
    }
  >
> {
  type FullEditedAyah = EditedAyahOverlayRow & {
    surah_number: number;
    verse_key: string;
    updated_at: string;
  };
  const cols = `id, surah_number, ayah_number, verse_key, arabic_text, transliteration, transliteration_bn,
                translation_bn, translation_en, tafsir_note_bn, tafsir_note_en, updated_at`;
  const limitSql = limit > 0 ? ` ORDER BY updated_at DESC LIMIT ${limit}` : " ORDER BY surah_number ASC, ayah_number ASC";

  const [recentRows, tafsirRows] = await Promise.all([
    surahNumber !== undefined
      ? readD1Safe<FullEditedAyah>(
          d1,
          `SELECT ${cols} FROM ayahs WHERE surah_number = ? AND updated_at >= ?${limitSql}`,
          [surahNumber, STATIC_SURAH_CUTOFF]
        )
      : readD1Safe<FullEditedAyah>(
          d1,
          `SELECT ${cols} FROM ayahs WHERE updated_at >= ?${limitSql}`,
          [STATIC_SURAH_CUTOFF]
        ),
    surahNumber !== undefined
      ? readD1Safe<FullEditedAyah>(
          d1,
          `SELECT ${cols} FROM ayahs
           WHERE surah_number = ?
             AND (TRIM(COALESCE(tafsir_note_bn, '')) <> '' OR TRIM(COALESCE(tafsir_note_en, '')) <> '')
           ORDER BY ayah_number ASC`,
          [surahNumber]
        )
      : readD1Safe<FullEditedAyah>(
          d1,
          `SELECT ${cols} FROM ayahs
           WHERE TRIM(COALESCE(tafsir_note_bn, '')) <> ''
              OR TRIM(COALESCE(tafsir_note_en, '')) <> ''${limitSql}`
        ),
  ]);

  const byId = new Map<number, FullEditedAyah>();
  for (const r of recentRows) byId.set(r.id, r);
  for (const r of tafsirRows) byId.set(r.id, r);
  return Array.from(byId.values());
}

/**
 * Syncs lightweight Quran editorial overlay tables (~150 KB total) from D1 into Supabase PostgreSQL
 * using batched multi-row SQL upserts. Supports full backfill or single-Surah incremental sync.
 */
export async function syncQuranOverlaysFromD1ToPostgres(
  d1: D1Database,
  pgDb: HybridDb,
  options: { surahNumber?: number; ensureSchema?: boolean } = {}
): Promise<{
  surahNumber: number | null;
  sources: number;
  flags: number;
  customTranslations: number;
  editedSurahs: number;
  editedAyahs: number;
  editedTranslations: number;
  editedWords: number;
}> {
  if (!pgDb.isPostgres) {
    throw new Error("Hyperdrive PostgreSQL backend is not enabled.");
  }

  if (options.ensureSchema) {
    for (const stmt of SUPABASE_SCHEMA_STATEMENTS) {
      await pgDb.run(stmt);
    }
  }

  const surahNumber = options.surahNumber;
  const stats = await loadQuranStats(d1);

  if (surahNumber === undefined) {
    const [
      sources,
      flags,
      customRows,
      editedSurahs,
      editedAyahs,
      editedTrans,
      editedWords,
    ] = await Promise.all([
      readD1Safe<TranslationSource & { created_at?: string }>(
        d1,
        `SELECT slug, external_resource_id, language, name_bn, name_en,
                author_bn, author_en, is_default, is_active, sort_order,
                COALESCE(created_at, '') AS created_at
         FROM translation_sources`
      ),
      readD1Safe<SurahOverlayFlagRow & { updated_at: string }>(
        d1,
        `SELECT surah_number, has_custom_translations, has_edited_ayahs, has_full_edits, updated_at
         FROM quran_surah_overlay_flags`
      ),
      readD1Safe<{
        ayah_id: number;
        surah_number: number;
        ayah_number: number;
        verse_key: string;
        source_slug: string;
        language: string;
        translation_text: string;
        updated_at: string;
      }>(
        d1,
        `SELECT ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
         FROM quran_custom_translations
         WHERE TRIM(translation_text) <> ''`
      ),
      readD1Safe<Surah>(
        d1,
        `SELECT surah_number, name_arabic, name_simple, name_english, name_bengali,
                revelation_place, revelation_order, bismillah_pre, ayah_count, summary_bn, summary_en, updated_at
         FROM surahs
         WHERE updated_at >= ?
            OR surah_number IN (SELECT surah_number FROM quran_surah_overlay_flags WHERE has_full_edits = 1)`,
        [STATIC_SURAH_CUTOFF]
      ),
      fetchEditedAyahsFromD1(d1),
      readD1Safe<{
        ayah_id: number;
        surah_number: number;
        ayah_number: number;
        verse_key: string;
        source_slug: string;
        language: string;
        translation_text: string;
        updated_at: string;
      }>(
        d1,
        `SELECT ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
         FROM ayah_translations
         WHERE updated_at >= ? AND TRIM(translation_text) <> ''`,
        [STATIC_SURAH_CUTOFF]
      ),
      readD1Safe<AyahWord & { updated_at: string }>(
        d1,
        `SELECT id, ayah_id, surah_number, ayah_number, word_position,
                arabic_word, transliteration, transliteration_bn,
                meaning_bn, meaning_en, audio_url, updated_at
         FROM ayah_words
         WHERE updated_at >= ?`,
        [STATIC_SURAH_CUTOFF]
      ),
    ]);

    // Clear and reload compact tables to eliminate any stale/deleted D1 rows cleanly
    await Promise.all([
      pgDb.run("DELETE FROM translation_sources"),
      pgDb.run("DELETE FROM quran_surah_overlay_flags"),
      pgDb.run("DELETE FROM quran_custom_translations"),
      pgDb.run("DELETE FROM quran_edited_surahs"),
      pgDb.run("DELETE FROM quran_edited_ayahs"),
      pgDb.run("DELETE FROM quran_edited_translations"),
      pgDb.run("DELETE FROM quran_edited_words"),
    ]);

    await batchUpsertPostgres(
      pgDb,
      `INSERT INTO translation_sources (
         slug, external_resource_id, language, name_bn, name_en,
         author_bn, author_en, is_default, is_active, sort_order, created_at
       )`,
      `ON CONFLICT (slug) DO UPDATE SET
         external_resource_id = excluded.external_resource_id,
         language = excluded.language,
         name_bn = excluded.name_bn,
         name_en = excluded.name_en,
         author_bn = excluded.author_bn,
         author_en = excluded.author_en,
         is_default = excluded.is_default,
         is_active = excluded.is_active,
         sort_order = excluded.sort_order`,
      11,
      sources.map((s) => [
        s.slug,
        s.external_resource_id ?? null,
        s.language,
        s.name_bn,
        s.name_en,
        s.author_bn ?? "",
        s.author_en ?? "",
        s.is_default ?? 0,
        s.is_active ?? 1,
        s.sort_order ?? 10,
        s.created_at ?? "",
      ])
    );

    await batchUpsertPostgres(
      pgDb,
      `INSERT INTO quran_surah_overlay_flags (
         surah_number, has_custom_translations, has_edited_ayahs, has_full_edits, updated_at
       )`,
      `ON CONFLICT (surah_number) DO UPDATE SET
         has_custom_translations = excluded.has_custom_translations,
         has_edited_ayahs = excluded.has_edited_ayahs,
         has_full_edits = excluded.has_full_edits,
         updated_at = excluded.updated_at`,
      5,
      flags.map((f) => [
        f.surah_number,
        f.has_custom_translations,
        f.has_edited_ayahs,
        f.has_full_edits,
        f.updated_at ?? "",
      ])
    );

    await batchUpsertPostgres(
      pgDb,
      `INSERT INTO quran_custom_translations (
         ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
       )`,
      `ON CONFLICT (ayah_id, source_slug) DO UPDATE SET
         translation_text = excluded.translation_text,
         updated_at = excluded.updated_at`,
      8,
      customRows.map((c) => [
        c.ayah_id,
        c.surah_number,
        c.ayah_number,
        c.verse_key,
        c.source_slug,
        c.language,
        c.translation_text,
        c.updated_at ?? "",
      ])
    );

    await batchUpsertPostgres(
      pgDb,
      `INSERT INTO quran_edited_surahs (
         surah_number, name_arabic, name_simple, name_english, name_bengali,
         revelation_place, revelation_order, bismillah_pre, ayah_count, summary_bn, summary_en, updated_at
       )`,
      `ON CONFLICT (surah_number) DO UPDATE SET
         name_arabic = excluded.name_arabic,
         name_simple = excluded.name_simple,
         name_english = excluded.name_english,
         name_bengali = excluded.name_bengali,
         revelation_place = excluded.revelation_place,
         revelation_order = excluded.revelation_order,
         bismillah_pre = excluded.bismillah_pre,
         ayah_count = excluded.ayah_count,
         summary_bn = excluded.summary_bn,
         summary_en = excluded.summary_en,
         updated_at = excluded.updated_at`,
      12,
      editedSurahs.map((s) => [
        s.surah_number,
        s.name_arabic,
        s.name_simple,
        s.name_english,
        s.name_bengali,
        s.revelation_place,
        s.revelation_order ?? 1,
        s.bismillah_pre ?? 1,
        s.ayah_count,
        s.summary_bn ?? "",
        s.summary_en ?? "",
        s.updated_at ?? "",
      ])
    );

    await batchUpsertPostgres(
      pgDb,
      `INSERT INTO quran_edited_ayahs (
         id, surah_number, ayah_number, verse_key, arabic_text,
         transliteration, transliteration_bn, translation_bn, translation_en,
         tafsir_note_bn, tafsir_note_en, updated_at
       )`,
      `ON CONFLICT (id) DO UPDATE SET
         arabic_text = excluded.arabic_text,
         transliteration = excluded.transliteration,
         transliteration_bn = excluded.transliteration_bn,
         translation_bn = excluded.translation_bn,
         translation_en = excluded.translation_en,
         tafsir_note_bn = excluded.tafsir_note_bn,
         tafsir_note_en = excluded.tafsir_note_en,
         updated_at = excluded.updated_at`,
      12,
      editedAyahs.map((a) => [
        a.id,
        a.surah_number,
        a.ayah_number,
        a.verse_key,
        a.arabic_text,
        a.transliteration ?? "",
        a.transliteration_bn ?? "",
        a.translation_bn ?? "",
        a.translation_en ?? "",
        a.tafsir_note_bn ?? "",
        a.tafsir_note_en ?? "",
        a.updated_at ?? "",
      ])
    );

    await batchUpsertPostgres(
      pgDb,
      `INSERT INTO quran_edited_translations (
         ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
       )`,
      `ON CONFLICT (ayah_id, source_slug) DO UPDATE SET
         translation_text = excluded.translation_text,
         updated_at = excluded.updated_at`,
      8,
      editedTrans.map((t) => [
        t.ayah_id,
        t.surah_number,
        t.ayah_number,
        t.verse_key,
        t.source_slug,
        t.language,
        t.translation_text,
        t.updated_at ?? "",
      ])
    );

    await batchUpsertPostgres(
      pgDb,
      `INSERT INTO quran_edited_words (
         id, ayah_id, surah_number, ayah_number, word_position,
         arabic_word, transliteration, transliteration_bn,
         meaning_bn, meaning_en, audio_url, updated_at
       )`,
      `ON CONFLICT (id) DO UPDATE SET
         arabic_word = excluded.arabic_word,
         transliteration = excluded.transliteration,
         transliteration_bn = excluded.transliteration_bn,
         meaning_bn = excluded.meaning_bn,
         meaning_en = excluded.meaning_en,
         audio_url = excluded.audio_url,
         updated_at = excluded.updated_at`,
      12,
      editedWords.map((w) => [
        w.id,
        w.ayah_id,
        w.surah_number,
        w.ayah_number,
        w.word_position,
        w.arabic_word,
        w.transliteration ?? "",
        w.transliteration_bn ?? "",
        w.meaning_bn ?? "",
        w.meaning_en ?? "",
        w.audio_url ?? "",
        w.updated_at ?? "",
      ])
    );

    await pgDb.run(
      `INSERT INTO quran_overlay_meta (
         id, cutoff, total_surahs, loaded_surahs, total_ayahs, total_translations, total_words, synced_at
       ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         cutoff = excluded.cutoff,
         total_surahs = excluded.total_surahs,
         loaded_surahs = excluded.loaded_surahs,
         total_ayahs = excluded.total_ayahs,
         total_translations = excluded.total_translations,
         total_words = excluded.total_words,
         synced_at = excluded.synced_at`,
      [
        STATIC_SURAH_CUTOFF,
        stats.total_surahs,
        stats.loaded_surahs,
        stats.total_ayahs,
        stats.total_translations,
        stats.total_words,
        new Date().toISOString(),
      ]
    );

    clearPostgresOverlayIsolateCache();
    pgOverlayMetaVerifiedAt = Date.now();

    return {
      surahNumber: null,
      sources: sources.length,
      flags: flags.length,
      customTranslations: customRows.length,
      editedSurahs: editedSurahs.length,
      editedAyahs: editedAyahs.length,
      editedTranslations: editedTrans.length,
      editedWords: editedWords.length,
    };
  }

  // Incremental single-Surah delta sync
  const [flagRow, customRows, surahRow, editedAyahs, editedTrans, editedWords] = await Promise.all([
    d1
      .prepare(
        `SELECT surah_number, has_custom_translations, has_edited_ayahs, has_full_edits, updated_at
         FROM quran_surah_overlay_flags WHERE surah_number = ?`
      )
      .bind(surahNumber)
      .first<SurahOverlayFlagRow & { updated_at: string }>()
      .catch(() => null),
    readD1Safe<{
      ayah_id: number;
      surah_number: number;
      ayah_number: number;
      verse_key: string;
      source_slug: string;
      language: string;
      translation_text: string;
      updated_at: string;
    }>(
      d1,
      `SELECT ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
       FROM quran_custom_translations
       WHERE surah_number = ? AND TRIM(translation_text) <> ''`,
      [surahNumber]
    ),
    d1
      .prepare(
        `SELECT surah_number, name_arabic, name_simple, name_english, name_bengali,
                revelation_place, revelation_order, bismillah_pre, ayah_count, summary_bn, summary_en, updated_at
         FROM surahs WHERE surah_number = ?`
      )
      .bind(surahNumber)
      .first<Surah>(),
    fetchEditedAyahsFromD1(d1, surahNumber),
    readD1Safe<{
      ayah_id: number;
      surah_number: number;
      ayah_number: number;
      verse_key: string;
      source_slug: string;
      language: string;
      translation_text: string;
      updated_at: string;
    }>(
      d1,
      `SELECT ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
       FROM ayah_translations
       WHERE surah_number = ? AND updated_at >= ? AND TRIM(translation_text) <> ''`,
      [surahNumber, STATIC_SURAH_CUTOFF]
    ),
    readD1Safe<AyahWord & { updated_at: string }>(
      d1,
      `SELECT id, ayah_id, surah_number, ayah_number, word_position,
              arabic_word, transliteration, transliteration_bn,
              meaning_bn, meaning_en, audio_url, updated_at
       FROM ayah_words
       WHERE surah_number = ? AND updated_at >= ?`,
      [surahNumber, STATIC_SURAH_CUTOFF]
    ),
  ]);

  await Promise.all([
    pgDb.run("DELETE FROM quran_custom_translations WHERE surah_number = ?", [surahNumber]),
    pgDb.run("DELETE FROM quran_edited_ayahs WHERE surah_number = ?", [surahNumber]),
    pgDb.run("DELETE FROM quran_edited_translations WHERE surah_number = ?", [surahNumber]),
    pgDb.run("DELETE FROM quran_edited_words WHERE surah_number = ?", [surahNumber]),
  ]);

  if (flagRow) {
    await pgDb.run(
      `INSERT INTO quran_surah_overlay_flags (
         surah_number, has_custom_translations, has_edited_ayahs, has_full_edits, updated_at
       ) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (surah_number) DO UPDATE SET
         has_custom_translations = excluded.has_custom_translations,
         has_edited_ayahs = excluded.has_edited_ayahs,
         has_full_edits = excluded.has_full_edits,
         updated_at = excluded.updated_at`,
      [
        flagRow.surah_number,
        flagRow.has_custom_translations,
        flagRow.has_edited_ayahs,
        flagRow.has_full_edits,
        flagRow.updated_at ?? "",
      ]
    );
  } else {
    await pgDb.run("DELETE FROM quran_surah_overlay_flags WHERE surah_number = ?", [surahNumber]);
  }

  if (surahRow && (flagRow?.has_full_edits === 1 || (surahRow.updated_at && surahRow.updated_at >= STATIC_SURAH_CUTOFF))) {
    await pgDb.run(
      `INSERT INTO quran_edited_surahs (
         surah_number, name_arabic, name_simple, name_english, name_bengali,
         revelation_place, revelation_order, bismillah_pre, ayah_count, summary_bn, summary_en, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (surah_number) DO UPDATE SET
         name_arabic = excluded.name_arabic,
         name_simple = excluded.name_simple,
         name_english = excluded.name_english,
         name_bengali = excluded.name_bengali,
         revelation_place = excluded.revelation_place,
         revelation_order = excluded.revelation_order,
         bismillah_pre = excluded.bismillah_pre,
         ayah_count = excluded.ayah_count,
         summary_bn = excluded.summary_bn,
         summary_en = excluded.summary_en,
         updated_at = excluded.updated_at`,
      [
        surahRow.surah_number,
        surahRow.name_arabic,
        surahRow.name_simple,
        surahRow.name_english,
        surahRow.name_bengali,
        surahRow.revelation_place,
        surahRow.revelation_order ?? 1,
        surahRow.bismillah_pre ?? 1,
        surahRow.ayah_count,
        surahRow.summary_bn ?? "",
        surahRow.summary_en ?? "",
        surahRow.updated_at ?? "",
      ]
    );
  } else {
    await pgDb.run("DELETE FROM quran_edited_surahs WHERE surah_number = ?", [surahNumber]);
  }

  await batchUpsertPostgres(
    pgDb,
    `INSERT INTO quran_custom_translations (
       ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
     )`,
    `ON CONFLICT (ayah_id, source_slug) DO UPDATE SET
       translation_text = excluded.translation_text,
       updated_at = excluded.updated_at`,
    8,
    customRows.map((c) => [
      c.ayah_id,
      c.surah_number,
      c.ayah_number,
      c.verse_key,
      c.source_slug,
      c.language,
      c.translation_text,
      c.updated_at ?? "",
    ])
  );

  await batchUpsertPostgres(
    pgDb,
    `INSERT INTO quran_edited_ayahs (
       id, surah_number, ayah_number, verse_key, arabic_text,
       transliteration, transliteration_bn, translation_bn, translation_en,
       tafsir_note_bn, tafsir_note_en, updated_at
     )`,
    `ON CONFLICT (id) DO UPDATE SET
       arabic_text = excluded.arabic_text,
       transliteration = excluded.transliteration,
       transliteration_bn = excluded.transliteration_bn,
       translation_bn = excluded.translation_bn,
       translation_en = excluded.translation_en,
       tafsir_note_bn = excluded.tafsir_note_bn,
       tafsir_note_en = excluded.tafsir_note_en,
       updated_at = excluded.updated_at`,
    12,
    editedAyahs.map((a) => [
      a.id,
      a.surah_number,
      a.ayah_number,
      a.verse_key,
      a.arabic_text,
      a.transliteration ?? "",
      a.transliteration_bn ?? "",
      a.translation_bn ?? "",
      a.translation_en ?? "",
      a.tafsir_note_bn ?? "",
      a.tafsir_note_en ?? "",
      a.updated_at ?? "",
    ])
  );

  await batchUpsertPostgres(
    pgDb,
    `INSERT INTO quran_edited_translations (
       ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
     )`,
    `ON CONFLICT (ayah_id, source_slug) DO UPDATE SET
       translation_text = excluded.translation_text,
       updated_at = excluded.updated_at`,
    8,
    editedTrans.map((t) => [
      t.ayah_id,
      t.surah_number,
      t.ayah_number,
      t.verse_key,
      t.source_slug,
      t.language,
      t.translation_text,
      t.updated_at ?? "",
    ])
  );

  await batchUpsertPostgres(
    pgDb,
    `INSERT INTO quran_edited_words (
       id, ayah_id, surah_number, ayah_number, word_position,
       arabic_word, transliteration, transliteration_bn,
       meaning_bn, meaning_en, audio_url, updated_at
     )`,
    `ON CONFLICT (id) DO UPDATE SET
       arabic_word = excluded.arabic_word,
       transliteration = excluded.transliteration,
       transliteration_bn = excluded.transliteration_bn,
       meaning_bn = excluded.meaning_bn,
       meaning_en = excluded.meaning_en,
       audio_url = excluded.audio_url,
       updated_at = excluded.updated_at`,
    12,
    editedWords.map((w) => [
      w.id,
      w.ayah_id,
      w.surah_number,
      w.ayah_number,
      w.word_position,
      w.arabic_word,
      w.transliteration ?? "",
      w.transliteration_bn ?? "",
      w.meaning_bn ?? "",
      w.meaning_en ?? "",
      w.audio_url ?? "",
      w.updated_at ?? "",
    ])
  );

  await pgDb.run(
    `UPDATE quran_overlay_meta SET
       total_surahs = ?,
       loaded_surahs = ?,
       total_ayahs = ?,
       total_translations = ?,
       total_words = ?,
       synced_at = ?
     WHERE id = 1`,
    [
      stats.total_surahs,
      stats.loaded_surahs,
      stats.total_ayahs,
      stats.total_translations,
      stats.total_words,
      new Date().toISOString(),
    ]
  );

  clearPostgresOverlayIsolateCache();
  pgOverlayMetaVerifiedAt = Date.now();

  await syncSurahFullTablesToPostgres(d1, pgDb, surahNumber).catch(() => {});

  return {
    surahNumber,
    sources: 0,
    flags: flagRow ? 1 : 0,
    customTranslations: customRows.length,
    editedSurahs: surahRow ? 1 : 0,
    editedAyahs: editedAyahs.length,
    editedTranslations: editedTrans.length,
    editedWords: editedWords.length,
  };
}

export async function syncSurahOverlayToSupabaseIfEnabled(
  c: Context<AppEnv>,
  surahNumber?: number
): Promise<boolean> {
  clearPostgresOverlayIsolateCache();
  if (!isHybridPostgresEnabled(c.env)) return true;

  const runSync = async (pgDb: HybridDb) => {
    await ensureQuranOverlayPostgresReady(c.env.DB, pgDb);
    await syncQuranOverlaysFromD1ToPostgres(c.env.DB, pgDb, {
      surahNumber,
      ensureSchema: false,
    });
    if (surahNumber) {
      await syncSurahSearchRowsToPostgres(c.env.DB, pgDb, surahNumber);
    }
  };

  try {
    const pgDb = getCommunityDb(c);
    if (pgDb.isPostgres) {
      await runSync(pgDb);
      clearPostgresOverlayIsolateCache();
      return true;
    }
  } catch (err) {
    console.warn("Pooled Supabase overlay sync failed, retrying via direct Hyperdrive:", err);
  }

  const directPg = openHyperdrivePostgresDirect(c.env);
  if (directPg) {
    try {
      await runSync(directPg);
      clearPostgresOverlayIsolateCache();
      return true;
    } catch (err) {
      console.error("Direct Supabase Quran overlay sync failed; activating D1 failover:", err);
      markPgUnhealthy();
      return false;
    } finally {
      await directPg.close().catch(() => {});
    }
  }

  markPgUnhealthy();
  return false;
}

/**
 * Ensures Supabase holds populated Quran overlay tables once per deployment.
 * Subsequent isolate hits pay zero D1 reads.
 */
export async function ensureQuranOverlayPostgresReady(
  d1: D1Database,
  pgDb: HybridDb | null
): Promise<boolean> {
  if (!pgDb || !pgDb.isPostgres) return false;
  if (Date.now() - pgOverlayMetaVerifiedAt < PG_META_VERIFY_TTL_MS) {
    return true;
  }

  if (pgOverlayInitPromise) {
    return pgOverlayInitPromise;
  }

  pgOverlayInitPromise = (async () => {
    try {
      const meta = await pgDb
        .first<OverlayMetaRow>(
          `SELECT synced_at, total_surahs, loaded_surahs, total_ayahs, total_translations, total_words
           FROM quran_overlay_meta WHERE id = 1`
        )
        .catch((err) => {
          if (isPgMissingTableError(err)) return null;
          throw err;
        });

      if (meta && meta.synced_at) {
        pgOverlayMetaVerifiedAt = Date.now();
        pgIsolateStats = {
          stats: {
            total_surahs: meta.total_surahs,
            loaded_surahs: meta.loaded_surahs,
            total_ayahs: meta.total_ayahs,
            total_translations: meta.total_translations,
            total_words: meta.total_words,
          },
          expiresAt: Date.now() + PG_ISOLATE_CACHE_TTL_MS,
        };
        return true;
      }

      await syncQuranOverlaysFromD1ToPostgres(d1, pgDb, { ensureSchema: true });
      return true;
    } catch (err) {
      console.warn("Supabase Quran overlay auto-bootstrap fallback to D1:", err);
      return false;
    } finally {
      pgOverlayInitPromise = null;
    }
  })();

  return pgOverlayInitPromise;
}

function getPgDbIfHybrid(c: Context<AppEnv>): HybridDb | null {
  if (!isHybridPostgresEnabled(c.env) || isPgCircuitOpen()) return null;
  const db = getCommunityDb(c);
  return db.isPostgres ? db : null;
}

export async function hybridLoadTranslationSources(
  c: Context<AppEnv>,
  options: { bypassIsolateCache?: boolean } = {}
): Promise<TranslationSource[]> {
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    if (!options.bypassIsolateCache && pgIsolateSources && Date.now() < pgIsolateSources.expiresAt) {
      return pgIsolateSources.sources;
    }
    try {
      const rows = await pgDb.all<TranslationSource>(
        `SELECT slug, external_resource_id, language, name_bn, name_en,
                author_bn, author_en, is_default, is_active, sort_order
         FROM translation_sources
         WHERE is_active = 1
         ORDER BY language ASC, sort_order ASC, slug ASC`
      );
      pgIsolateSources = { sources: rows, expiresAt: Date.now() + PG_ISOLATE_CACHE_TTL_MS };
      return rows;
    } catch (err) {
      if (!isPgAvailabilityError(err)) throw err;
      markPgUnhealthy();
    }
  }

  return loadActiveTranslationSources(c.env.DB);
}

export async function hybridLoadQuranStats(c: Context<AppEnv>): Promise<QuranStatsSnapshot> {
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    if (pgIsolateStats && Date.now() < pgIsolateStats.expiresAt) {
      return pgIsolateStats.stats;
    }
    try {
      const row = await pgDb.first<QuranStatsSnapshot>(
        `SELECT total_surahs, loaded_surahs, total_ayahs, total_translations, total_words
         FROM quran_overlay_meta WHERE id = 1`
      );
      if (row && row.total_ayahs > 0) {
        pgIsolateStats = { stats: row, expiresAt: Date.now() + PG_ISOLATE_CACHE_TTL_MS };
        return row;
      }
    } catch (err) {
      if (!isPgAvailabilityError(err)) throw err;
      markPgUnhealthy();
    }
  }

  return loadQuranStats(c.env.DB);
}

export async function hybridLoadOverlayFlagsMap(
  c: Context<AppEnv>,
  options: { bypassIsolateCache?: boolean } = {}
): Promise<Map<number, SurahOverlayFlagRow> | null> {
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    if (!options.bypassIsolateCache && pgIsolateFlags && Date.now() < pgIsolateFlags.expiresAt) {
      return pgIsolateFlags.flags;
    }
    try {
      const rows = await pgDb.all<SurahOverlayFlagRow>(
        `SELECT surah_number, has_custom_translations, has_edited_ayahs, has_full_edits, updated_at
         FROM quran_surah_overlay_flags`
      );
      const map = new Map<number, SurahOverlayFlagRow>();
      for (const r of rows) map.set(r.surah_number, r);
      pgIsolateFlags = { flags: map, expiresAt: Date.now() + PG_ISOLATE_CACHE_TTL_MS };
      return map;
    } catch (err) {
      if (!isPgAvailabilityError(err)) throw err;
      markPgUnhealthy();
    }
  }

  try {
    return await loadOverlayFlagsMap(c.env.DB, {
      bypassIsolateCache: options.bypassIsolateCache,
    });
  } catch (err) {
    if (isD1QuotaError(err)) return new Map();
    throw err;
  }
}

export async function hybridLoadEditedSurahMetaMap(
  c: Context<AppEnv>,
  options: { bypassIsolateCache?: boolean } = {}
): Promise<Map<number, Surah> | null> {
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    if (
      !options.bypassIsolateCache &&
      pgIsolateEditedSurahs &&
      Date.now() < pgIsolateEditedSurahs.expiresAt
    ) {
      return pgIsolateEditedSurahs.surahs;
    }
    try {
      const rows = await pgDb.all<Surah>(
        `SELECT surah_number, name_arabic, name_simple, name_english, name_bengali,
                revelation_place, revelation_order, bismillah_pre, ayah_count, summary_bn, summary_en, updated_at
         FROM quran_edited_surahs`
      );
      const map = new Map<number, Surah>();
      for (const r of rows) {
        map.set(r.surah_number, { ...r, id: r.surah_number });
      }
      pgIsolateEditedSurahs = { surahs: map, expiresAt: Date.now() + PG_ISOLATE_CACHE_TTL_MS };
      return map;
    } catch (err) {
      if (!isPgAvailabilityError(err)) throw err;
      markPgUnhealthy();
    }
  }

  return null;
}

export async function hybridLoadSurahOverlay(
  c: Context<AppEnv>,
  surahNumber: number,
  options: { staticSurah?: Surah | null; bypassIsolateCache?: boolean } = {}
): Promise<SurahOverlayPayload> {
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    try {
      const bypass = Boolean(options.bypassIsolateCache);
      const [flagsMap, translationSources, editedSurahMap] = await Promise.all([
        hybridLoadOverlayFlagsMap(c, { bypassIsolateCache: bypass }),
        hybridLoadTranslationSources(c, { bypassIsolateCache: bypass }),
        hybridLoadEditedSurahMetaMap(c, { bypassIsolateCache: bypass }),
      ]);

      const flag = flagsMap?.get(surahNumber);
      const editedSurah = editedSurahMap?.get(surahNumber) ?? null;
      const surah = editedSurah ?? options.staticSurah ?? null;

      if (!flag) {
        return {
          surah,
          translation_sources: translationSources,
          custom_translations: [],
          edited_ayahs: [],
          edited_words: null,
          has_full_edits: false,
        };
      }

      const hasFullEdits = flag.has_full_edits === 1;
      const [customRows, editedTransRows, editedAyahs, editedWords] = await Promise.all([
        flag.has_custom_translations === 1
          ? pgDb.all<{
              ayah_number: number;
              source_slug: string;
              language: "bn" | "en";
              translation_text: string;
            }>(
              `SELECT ayah_number, source_slug, language, translation_text
               FROM quran_custom_translations
               WHERE surah_number = ?
               ORDER BY ayah_number ASC`,
              [surahNumber]
            )
          : Promise.resolve([]),
        hasFullEdits
          ? pgDb.all<{
              ayah_number: number;
              source_slug: string;
              language: "bn" | "en";
              translation_text: string;
            }>(
              `SELECT ayah_number, source_slug, language, translation_text
               FROM quran_edited_translations
               WHERE surah_number = ?
               ORDER BY ayah_number ASC`,
              [surahNumber]
            )
          : Promise.resolve([]),
        flag.has_edited_ayahs === 1 || hasFullEdits
          ? pgDb.all<EditedAyahOverlayRow>(
              `SELECT id, ayah_number, arabic_text, transliteration, transliteration_bn,
                      translation_bn, translation_en, tafsir_note_bn, tafsir_note_en, updated_at
               FROM quran_edited_ayahs
               WHERE surah_number = ?
               ORDER BY ayah_number ASC`,
              [surahNumber]
            )
          : Promise.resolve([]),
        hasFullEdits
          ? pgDb.all<AyahWord>(
              `SELECT id, ayah_id, surah_number, ayah_number, word_position,
                      arabic_word, transliteration, transliteration_bn,
                      meaning_bn, meaning_en, audio_url, updated_at
               FROM quran_edited_words
               WHERE surah_number = ?
               ORDER BY ayah_number ASC, word_position ASC`,
              [surahNumber]
            )
          : Promise.resolve(null),
      ]);

      const mergedTransMap = new Map<
        string,
        { ayah_number: number; source_slug: string; language: "bn" | "en"; translation_text: string }
      >();
      for (const row of editedTransRows) {
        mergedTransMap.set(`${row.ayah_number}:${row.source_slug}`, row);
      }
      for (const row of customRows) {
        mergedTransMap.set(`${row.ayah_number}:${row.source_slug}`, row);
      }

      return {
        surah,
        translation_sources: translationSources,
        custom_translations: Array.from(mergedTransMap.values()),
        edited_ayahs: editedAyahs,
        edited_words: editedWords && editedWords.length > 0 ? editedWords : null,
        has_full_edits: hasFullEdits,
      };
    } catch (err) {
      if (!isPgAvailabilityError(err)) throw err;
      markPgUnhealthy();
    }
  }

  try {
    return await loadSurahOverlayFromD1(c.env.DB, surahNumber, options);
  } catch (err) {
    if (isD1QuotaError(err) && options.staticSurah) {
      return {
        surah: options.staticSurah,
        translation_sources: [],
        custom_translations: [],
        edited_ayahs: [],
        edited_words: null,
        has_full_edits: false,
      };
    }
    throw err;
  }
}

export async function hybridLoadCustomTranslationsByVerseKeys(
  c: Context<AppEnv>,
  verseKeys: string[]
): Promise<Array<{ verse_key: string; source_slug: string; translation_text: string }>> {
  if (verseKeys.length === 0) return [];
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    try {
      const placeholders = verseKeys.map(() => "?").join(", ");
      return await pgDb.all<{ verse_key: string; source_slug: string; translation_text: string }>(
        `SELECT verse_key, source_slug, translation_text
         FROM quran_custom_translations
         WHERE verse_key IN (${placeholders})`,
        verseKeys
      );
    } catch (err) {
      if (!isPgAvailabilityError(err)) throw err;
      markPgUnhealthy();
    }
  }

  try {
    return await loadCustomTranslationsByVerseKeys(c.env.DB, verseKeys);
  } catch (err) {
    if (isD1QuotaError(err)) return [];
    throw err;
  }
}

export async function hybridLoadEditedAyahsByVerseKeys(
  c: Context<AppEnv>,
  verseKeys: string[]
): Promise<
  Map<string, { arabic_text: string; translation_bn: string; translation_en: string }> | null
> {
  if (verseKeys.length === 0) return new Map();
  const pgDb = getPgDbIfHybrid(c);
  if (!pgDb || !(await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    return null;
  }
  try {
    const placeholders = verseKeys.map(() => "?").join(", ");
    const rows = await pgDb.all<{
      verse_key: string;
      arabic_text: string;
      translation_bn: string;
      translation_en: string;
    }>(
      `SELECT verse_key, arabic_text, translation_bn, translation_en
       FROM quran_edited_ayahs
       WHERE verse_key IN (${placeholders})`,
      verseKeys
    );
    const map = new Map<
      string,
      { arabic_text: string; translation_bn: string; translation_en: string }
    >();
    for (const r of rows) {
      map.set(r.verse_key, {
        arabic_text: r.arabic_text,
        translation_bn: r.translation_bn,
        translation_en: r.translation_en,
      });
    }
    return map;
  } catch (err) {
    if (!isPgAvailabilityError(err)) throw err;
    markPgUnhealthy();
    return null;
  }
}

export async function hybridLoadNotificationAyahUpdates(c: Context<AppEnv>): Promise<{
  customTransRows: NotificationTransRow[];
  recentTransRows: NotificationTransRow[];
  editedAyahRows: NotificationAyahRow[];
  sources: TranslationSource[];
}> {
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    try {
      const [customTransRows, recentTransRows, editedAyahRows, sources] = await Promise.all([
        pgDb.all<NotificationTransRow>(
          `SELECT surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
           FROM quran_custom_translations
           WHERE TRIM(translation_text) <> ''
           ORDER BY updated_at DESC
           LIMIT 80`
        ),
        pgDb.all<NotificationTransRow>(
          `SELECT surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
           FROM quran_edited_translations
           WHERE TRIM(translation_text) <> ''
           ORDER BY updated_at DESC
           LIMIT 80`
        ),
        pgDb.all<NotificationAyahRow>(
          `SELECT surah_number, ayah_number, verse_key, translation_bn, translation_en,
                  tafsir_note_bn, tafsir_note_en, updated_at
           FROM quran_edited_ayahs
           ORDER BY updated_at DESC
           LIMIT 50`
        ),
        hybridLoadTranslationSources(c).catch(() => []),
      ]);

      return { customTransRows, recentTransRows, editedAyahRows, sources };
    } catch (err) {
      if (!isPgAvailabilityError(err)) throw err;
      markPgUnhealthy();
    }
  }

  const d1 = c.env.DB;
  const [customTransRows, recentTransRows, recentEditedAyahs, tafsirEditedAyahs, sources] =
    await Promise.all([
      readD1Safe<NotificationTransRow>(
        d1,
        `SELECT surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
         FROM quran_custom_translations
         WHERE TRIM(translation_text) <> ''
         ORDER BY updated_at DESC
         LIMIT 80`
      ).catch(async (err) => {
        if (!isMissingTableError(err)) return [];
        return readD1Safe<NotificationTransRow>(
          d1,
          `SELECT surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
           FROM ayah_translations
           WHERE source_slug IN ('amilus_bn', 'amilus_en')
             AND TRIM(translation_text) <> ''
           ORDER BY updated_at DESC
           LIMIT 80`
        ).catch(() => []);
      }),
      readD1Safe<NotificationTransRow>(
        d1,
        `SELECT surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
         FROM ayah_translations
         WHERE updated_at >= ? AND TRIM(translation_text) <> ''
         ORDER BY updated_at DESC
         LIMIT 80`,
        [STATIC_SURAH_CUTOFF]
      ).catch(() => []),
      readD1Safe<NotificationAyahRow>(
        d1,
        `SELECT surah_number, ayah_number, verse_key, translation_bn, translation_en,
                tafsir_note_bn, tafsir_note_en, updated_at
         FROM ayahs
         WHERE updated_at >= ?
         ORDER BY updated_at DESC
         LIMIT 50`,
        [STATIC_SURAH_CUTOFF]
      ).catch(() => []),
      readD1Safe<NotificationAyahRow>(
        d1,
        `SELECT surah_number, ayah_number, verse_key, translation_bn, translation_en,
                tafsir_note_bn, tafsir_note_en, updated_at
         FROM ayahs
         WHERE TRIM(COALESCE(tafsir_note_bn, '')) <> ''
            OR TRIM(COALESCE(tafsir_note_en, '')) <> ''
         ORDER BY updated_at DESC
         LIMIT 50`
      ).catch(() => []),
      loadActiveTranslationSources(d1).catch(() => []),
    ]);

  const ayahByVk = new Map<string, NotificationAyahRow>();
  for (const row of recentEditedAyahs) ayahByVk.set(row.verse_key, row);
  for (const row of tafsirEditedAyahs) ayahByVk.set(row.verse_key, row);

  const editedAyahRows = Array.from(ayahByVk.values())
    .sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || ""))
    .slice(0, 50);

  return { customTransRows, recentTransRows, editedAyahRows, sources };
}

async function ensurePgQuranSearchSchema(pgDb: HybridDb): Promise<void> {
  await pgDb.run(
    `CREATE TABLE IF NOT EXISTS quran_ayah_search (
       ayah_id INTEGER PRIMARY KEY,
       surah_number INTEGER NOT NULL,
       ayah_number INTEGER NOT NULL,
       verse_key TEXT NOT NULL UNIQUE,
       arabic_text TEXT NOT NULL,
       transliteration TEXT NOT NULL DEFAULT '',
       transliteration_bn TEXT NOT NULL DEFAULT '',
       translation_bn TEXT NOT NULL DEFAULT '',
       translation_en TEXT NOT NULL DEFAULT '',
       search_text TEXT NOT NULL DEFAULT '',
       updated_at TEXT NOT NULL DEFAULT ''
     )`
  );
  await pgDb.run(
    `CREATE INDEX IF NOT EXISTS idx_pg_quran_search_surah ON quran_ayah_search(surah_number, ayah_number)`
  );
  await pgDb.run(`CREATE EXTENSION IF NOT EXISTS pg_trgm`).catch(() => {});
  await pgDb
    .run(
      `CREATE INDEX IF NOT EXISTS idx_pg_quran_search_trgm ON quran_ayah_search USING gin (search_text gin_trgm_ops)`
    )
    .catch(() => {});
  await pgDb.run(`ALTER TABLE quran_ayah_search ENABLE ROW LEVEL SECURITY`).catch(() => {});
}

export async function syncSurahSearchRowsToPostgres(
  d1: D1Database,
  pgDb: HybridDb,
  surahNumber: number
): Promise<number> {
  if (!pgDb.isPostgres) return 0;
  await ensurePgQuranSearchSchema(pgDb);

  const { results } = await d1
    .prepare(
      `${AYAH_FTS_SOURCE_SELECT.replace("FROM ayahs a", "FROM ayahs a")} WHERE a.surah_number = ?`
    )
    .bind(surahNumber)
    .all<AyahFtsSourceRow & { surah_number?: number; ayah_number?: number; updated_at?: string }>()
    .catch(() => ({ results: [] }));

  const { results: metaRows } = await d1
    .prepare(
      `SELECT id, surah_number, ayah_number, verse_key, arabic_text, transliteration, transliteration_bn,
              translation_bn, translation_en, updated_at
       FROM ayahs WHERE surah_number = ? ORDER BY ayah_number ASC`
    )
    .bind(surahNumber)
    .all<{
      id: number;
      surah_number: number;
      ayah_number: number;
      verse_key: string;
      arabic_text: string;
      transliteration: string;
      transliteration_bn: string;
      translation_bn: string;
      translation_en: string;
      updated_at: string;
    }>()
    .catch(() => ({ results: [] }));

  if (metaRows.length === 0) return 0;
  const ftsById = new Map(results.map((r) => [r.id, r]));

  const batchRows = metaRows.map((a) => {
    const ftsRow = ftsById.get(a.id) ?? {
      id: a.id,
      verse_key: a.verse_key,
      arabic_text: a.arabic_text,
      transliteration: a.transliteration,
      transliteration_bn: a.transliteration_bn,
      translation_bn: a.translation_bn,
      translation_en: a.translation_en,
      extra_translations: "",
      words_arabic: "",
      words_text: "",
    };
    const canonicalId = a.surah_number * 1000 + a.ayah_number;
    return [
      canonicalId,
      a.surah_number,
      a.ayah_number,
      a.verse_key,
      a.arabic_text,
      a.transliteration ?? "",
      a.transliteration_bn ?? "",
      a.translation_bn ?? "",
      a.translation_en ?? "",
      buildAyahFtsSearchText(ftsRow),
      a.updated_at ?? "",
    ];
  });

  await pgDb
    .run("DELETE FROM quran_ayah_search WHERE surah_number = ? AND ayah_id <> (surah_number * 1000 + ayah_number)", [
      surahNumber,
    ])
    .catch(() => {});

  await batchUpsertPostgres(
    pgDb,
    `INSERT INTO quran_ayah_search (
       ayah_id, surah_number, ayah_number, verse_key, arabic_text,
       transliteration, transliteration_bn, translation_bn, translation_en,
       search_text, updated_at
     )`,
    `ON CONFLICT (ayah_id) DO UPDATE SET
       surah_number = excluded.surah_number,
       ayah_number = excluded.ayah_number,
       verse_key = excluded.verse_key,
       arabic_text = excluded.arabic_text,
       transliteration = excluded.transliteration,
       transliteration_bn = excluded.transliteration_bn,
       translation_bn = excluded.translation_bn,
       translation_en = excluded.translation_en,
       search_text = excluded.search_text,
       updated_at = excluded.updated_at`,
    11,
    batchRows,
    60
  );
  return batchRows.length;
}

export async function seedPgQuranSearchFromAssets(
  c: Context<AppEnv>,
  pgDb: HybridDb,
  options: { startSurah?: number; endSurah?: number } = {}
): Promise<number> {
  if (!pgDb.isPostgres || !c.env.ASSETS) return 0;
  await ensurePgQuranSearchSchema(pgDb);

  const [flagRows, sourceRows, editedSurahRows] = await Promise.all([
    pgDb
      .all<SurahOverlayFlagRow>(
        `SELECT surah_number, has_custom_translations, has_edited_ayahs, has_full_edits
         FROM quran_surah_overlay_flags`
      )
      .catch(() => []),
    pgDb
      .all<TranslationSource>(
        `SELECT slug, external_resource_id, language, name_bn, name_en,
                author_bn, author_en, is_default, is_active, sort_order
         FROM translation_sources WHERE is_active = 1`
      )
      .catch(() => []),
    pgDb
      .all<Surah>(
        `SELECT surah_number, name_arabic, name_simple, name_english, name_bengali,
                revelation_place, revelation_order, bismillah_pre, ayah_count, summary_bn, summary_en, updated_at
         FROM quran_edited_surahs`
      )
      .catch(() => []),
  ]);

  const flagsMap = new Map(flagRows.map((f) => [f.surah_number, f]));
  const editedSurahMap = new Map(editedSurahRows.map((s) => [s.surah_number, { ...s, id: s.surah_number }]));

  const startSurah = Math.max(1, Math.min(114, options.startSurah ?? 1));
  const endSurah = Math.max(startSurah, Math.min(114, options.endSurah ?? 114));

  let totalUpserted = 0;
  for (let surahNumber = startSurah; surahNumber <= endSurah; surahNumber++) {
    const bundle = await fetchWorkerAssetJson<StaticSurahBundle>(
      c,
      `/data/surahs/${surahNumber}.json`
    );
    if (!bundle?.surah || !Array.isArray(bundle.ayahs)) continue;

    const flag = flagsMap.get(surahNumber);
    let ayahs = bundle.ayahs;
    if (flag) {
      const hasFullEdits = flag.has_full_edits === 1;
      const [customRows, editedTransRows, editedAyahs, editedWords] = await Promise.all([
        flag.has_custom_translations === 1
          ? pgDb
              .all<{
                ayah_number: number;
                source_slug: string;
                language: "bn" | "en";
                translation_text: string;
              }>(
                `SELECT ayah_number, source_slug, language, translation_text
                 FROM quran_custom_translations WHERE surah_number = ?`,
                [surahNumber]
              )
              .catch(() => [])
          : Promise.resolve([]),
        hasFullEdits
          ? pgDb
              .all<{
                ayah_number: number;
                source_slug: string;
                language: "bn" | "en";
                translation_text: string;
              }>(
                `SELECT ayah_number, source_slug, language, translation_text
                 FROM quran_edited_translations WHERE surah_number = ?`,
                [surahNumber]
              )
              .catch(() => [])
          : Promise.resolve([]),
        flag.has_edited_ayahs === 1 || hasFullEdits
          ? pgDb
              .all<EditedAyahOverlayRow>(
                `SELECT id, ayah_number, arabic_text, transliteration, transliteration_bn,
                        translation_bn, translation_en, tafsir_note_bn, tafsir_note_en, updated_at
                 FROM quran_edited_ayahs WHERE surah_number = ?`,
                [surahNumber]
              )
              .catch(() => [])
          : Promise.resolve([]),
        hasFullEdits
          ? pgDb
              .all<AyahWord>(
                `SELECT id, ayah_id, surah_number, ayah_number, word_position,
                        arabic_word, transliteration, transliteration_bn,
                        meaning_bn, meaning_en, audio_url, updated_at
                 FROM quran_edited_words WHERE surah_number = ?`,
                [surahNumber]
              )
              .catch(() => [])
          : Promise.resolve(null),
      ]);

      const mergedTrans = new Map<
        string,
        { ayah_number: number; source_slug: string; language: "bn" | "en"; translation_text: string }
      >();
      for (const r of editedTransRows) mergedTrans.set(`${r.ayah_number}:${r.source_slug}`, r);
      for (const r of customRows) mergedTrans.set(`${r.ayah_number}:${r.source_slug}`, r);

      ayahs = mergeSurahWithOverlay(bundle, {
        surah: editedSurahMap.get(surahNumber) ?? bundle.surah,
        translation_sources: sourceRows,
        custom_translations: Array.from(mergedTrans.values()),
        edited_ayahs: editedAyahs,
        edited_words: editedWords && editedWords.length > 0 ? editedWords : null,
        has_full_edits: hasFullEdits,
      }).ayahs;
    }

    const rows = ayahs.map((a) => {
      const words = Array.isArray(a.words) ? a.words : [];
      const translations = Array.isArray(a.translations) ? a.translations : [];
      const canonicalId = a.surah_number * 1000 + a.ayah_number;
      const searchText = buildAyahFtsSearchText({
        id: canonicalId,
        verse_key: a.verse_key,
        arabic_text: a.arabic_text,
        transliteration: a.transliteration ?? "",
        transliteration_bn: a.transliteration_bn ?? "",
        translation_bn: a.translation_bn ?? "",
        translation_en: a.translation_en ?? "",
        extra_translations: [
          ...translations.map((t) => t.translation_text),
          a.tafsir_note_bn ?? "",
          a.tafsir_note_en ?? "",
        ]
          .filter(Boolean)
          .join(" "),
        words_arabic: words.map((w) => w.arabic_word).join(" "),
        words_text: words.map((w) => `${w.arabic_word} ${w.meaning_bn} ${w.meaning_en}`).join(" "),
      });
      return [
        canonicalId,
        a.surah_number,
        a.ayah_number,
        a.verse_key,
        a.arabic_text,
        a.transliteration ?? "",
        a.transliteration_bn ?? "",
        a.translation_bn ?? "",
        a.translation_en ?? "",
        searchText,
        a.updated_at ?? "",
      ];
    });

    await batchUpsertPostgres(
      pgDb,
      `INSERT INTO quran_ayah_search (
         ayah_id, surah_number, ayah_number, verse_key, arabic_text,
         transliteration, transliteration_bn, translation_bn, translation_en,
         search_text, updated_at
       )`,
      `ON CONFLICT (ayah_id) DO UPDATE SET
         surah_number = excluded.surah_number,
         ayah_number = excluded.ayah_number,
         verse_key = excluded.verse_key,
         arabic_text = excluded.arabic_text,
         transliteration = excluded.transliteration,
         transliteration_bn = excluded.transliteration_bn,
         translation_bn = excluded.translation_bn,
         translation_en = excluded.translation_en,
         search_text = excluded.search_text,
         updated_at = excluded.updated_at`,
      11,
      rows,
      80
    );
    totalUpserted += rows.length;
  }

  pgSearchVerifiedAt = Date.now();
  return totalUpserted;
}

const PG_FULL_QURAN_TABLES_SQL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS surahs (
    id BIGINT,
    surah_number INTEGER PRIMARY KEY,
    name_arabic TEXT NOT NULL,
    name_simple TEXT NOT NULL,
    name_english TEXT NOT NULL,
    name_bengali TEXT NOT NULL,
    revelation_place TEXT NOT NULL CHECK (revelation_place IN ('makkah', 'madinah')),
    revelation_order INTEGER NOT NULL DEFAULT 1,
    bismillah_pre INTEGER NOT NULL DEFAULT 1,
    ayah_count INTEGER NOT NULL DEFAULT 0,
    summary_bn TEXT NOT NULL DEFAULT '',
    summary_en TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS ayahs (
    id BIGINT PRIMARY KEY,
    surah_number INTEGER NOT NULL,
    ayah_number INTEGER NOT NULL,
    verse_key TEXT NOT NULL UNIQUE,
    juz_number INTEGER NOT NULL DEFAULT 1,
    page_number INTEGER NOT NULL DEFAULT 1,
    arabic_text TEXT NOT NULL,
    transliteration TEXT NOT NULL DEFAULT '',
    transliteration_bn TEXT NOT NULL DEFAULT '',
    translation_bn TEXT NOT NULL DEFAULT '',
    translation_en TEXT NOT NULL DEFAULT '',
    tafsir_note_bn TEXT NOT NULL DEFAULT '',
    tafsir_note_en TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT '',
    UNIQUE (surah_number, ayah_number)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pg_ayahs_surah ON ayahs(surah_number, ayah_number)`,
  `CREATE TABLE IF NOT EXISTS ayah_translations (
    ayah_id BIGINT NOT NULL,
    surah_number INTEGER NOT NULL,
    ayah_number INTEGER NOT NULL,
    verse_key TEXT NOT NULL,
    source_slug TEXT NOT NULL,
    language TEXT NOT NULL CHECK (language IN ('bn', 'en')),
    translation_text TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (ayah_id, source_slug)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pg_ayah_trans_surah ON ayah_translations(surah_number, ayah_number)`,
  `CREATE INDEX IF NOT EXISTS idx_pg_ayah_trans_vk ON ayah_translations(verse_key, source_slug)`,
  `CREATE TABLE IF NOT EXISTS ayah_words (
    ayah_id BIGINT NOT NULL,
    surah_number INTEGER NOT NULL,
    ayah_number INTEGER NOT NULL,
    word_position INTEGER NOT NULL,
    arabic_word TEXT NOT NULL,
    transliteration TEXT NOT NULL DEFAULT '',
    transliteration_bn TEXT NOT NULL DEFAULT '',
    meaning_bn TEXT NOT NULL DEFAULT '',
    meaning_en TEXT NOT NULL DEFAULT '',
    audio_url TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (ayah_id, word_position)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pg_ayah_words_surah ON ayah_words(surah_number, ayah_number, word_position)`,
  `ALTER TABLE surahs ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ayahs ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ayah_translations ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ayah_words ENABLE ROW LEVEL SECURITY`,
];

let pgFullQuranSchemaReady = false;
async function ensurePgFullQuranSchema(pgDb: HybridDb): Promise<void> {
  if (!pgDb.isPostgres || pgFullQuranSchemaReady) return;
  for (const stmt of PG_FULL_QURAN_TABLES_SQL) {
    await pgDb.run(stmt).catch(() => {});
  }
  pgFullQuranSchemaReady = true;
}

/**
 * Mirrors canonical Surah, Ayahs, all Translations (classic + editorial), and all Word-by-Word
 * meanings for a single Surah from D1 into Supabase PostgreSQL permanently.
 */
export async function syncSurahFullTablesToPostgres(
  d1: D1Database,
  pgDb: HybridDb,
  surahNumber: number,
  options: { ensureSchema?: boolean } = {}
): Promise<{ ayahs: number; translations: number; words: number }> {
  if (!pgDb.isPostgres) return { ayahs: 0, translations: 0, words: 0 };
  if (options.ensureSchema !== false) {
    await ensurePgFullQuranSchema(pgDb);
  }

  const [surahRow, ayahRows, transRows, wordRows] = await Promise.all([
    d1
      .prepare(
        `SELECT id, surah_number, name_arabic, name_simple, name_english, name_bengali,
                revelation_place, revelation_order, bismillah_pre, ayah_count, summary_bn, summary_en, updated_at
         FROM surahs WHERE surah_number = ?`
      )
      .bind(surahNumber)
      .first<Surah & { updated_at?: string }>(),
    readD1Safe<{
      id: number;
      surah_number: number;
      ayah_number: number;
      verse_key: string;
      juz_number: number;
      page_number: number;
      arabic_text: string;
      transliteration: string;
      transliteration_bn: string;
      translation_bn: string;
      translation_en: string;
      tafsir_note_bn: string;
      tafsir_note_en: string;
      updated_at: string;
    }>(
      d1,
      `SELECT id, surah_number, ayah_number, verse_key, juz_number, page_number,
              arabic_text, transliteration, transliteration_bn, translation_bn, translation_en,
              tafsir_note_bn, tafsir_note_en, updated_at
       FROM ayahs WHERE surah_number = ? ORDER BY ayah_number ASC`,
      [surahNumber]
    ),
    readD1Safe<{
      ayah_id: number;
      surah_number: number;
      ayah_number: number;
      verse_key: string;
      source_slug: string;
      language: string;
      translation_text: string;
      updated_at: string;
    }>(
      d1,
      `SELECT ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
       FROM ayah_translations WHERE surah_number = ?`,
      [surahNumber]
    ),
    readD1Safe<AyahWord & { updated_at?: string }>(
      d1,
      `SELECT ayah_id, surah_number, ayah_number, word_position,
              arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url, updated_at
       FROM ayah_words WHERE surah_number = ? ORDER BY ayah_number ASC, word_position ASC`,
      [surahNumber]
    ),
  ]);

  if (surahRow) {
    await pgDb.run(
      `INSERT INTO surahs (
         id, surah_number, name_arabic, name_simple, name_english, name_bengali,
         revelation_place, revelation_order, bismillah_pre, ayah_count, summary_bn, summary_en, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (surah_number) DO UPDATE SET
         id = excluded.id,
         name_arabic = excluded.name_arabic,
         name_simple = excluded.name_simple,
         name_english = excluded.name_english,
         name_bengali = excluded.name_bengali,
         revelation_place = excluded.revelation_place,
         revelation_order = excluded.revelation_order,
         bismillah_pre = excluded.bismillah_pre,
         ayah_count = excluded.ayah_count,
         summary_bn = excluded.summary_bn,
         summary_en = excluded.summary_en,
         updated_at = excluded.updated_at`,
      [
        surahRow.id ?? surahRow.surah_number,
        surahRow.surah_number,
        surahRow.name_arabic,
        surahRow.name_simple,
        surahRow.name_english,
        surahRow.name_bengali,
        surahRow.revelation_place,
        surahRow.revelation_order ?? 1,
        surahRow.bismillah_pre ?? 1,
        surahRow.ayah_count,
        surahRow.summary_bn ?? "",
        surahRow.summary_en ?? "",
        surahRow.updated_at ?? "",
      ]
    );
  }

  await batchUpsertPostgres(
    pgDb,
    `INSERT INTO ayahs (
       id, surah_number, ayah_number, verse_key, juz_number, page_number,
       arabic_text, transliteration, transliteration_bn, translation_bn, translation_en,
       tafsir_note_bn, tafsir_note_en, updated_at
     )`,
    `ON CONFLICT (id) DO UPDATE SET
       surah_number = excluded.surah_number,
       ayah_number = excluded.ayah_number,
       verse_key = excluded.verse_key,
       juz_number = excluded.juz_number,
       page_number = excluded.page_number,
       arabic_text = excluded.arabic_text,
       transliteration = excluded.transliteration,
       transliteration_bn = excluded.transliteration_bn,
       translation_bn = excluded.translation_bn,
       translation_en = excluded.translation_en,
       tafsir_note_bn = excluded.tafsir_note_bn,
       tafsir_note_en = excluded.tafsir_note_en,
       updated_at = excluded.updated_at`,
    14,
    ayahRows.map((a) => [
      a.id,
      a.surah_number,
      a.ayah_number,
      a.verse_key,
      a.juz_number ?? 1,
      a.page_number ?? 1,
      a.arabic_text,
      a.transliteration ?? "",
      a.transliteration_bn ?? "",
      a.translation_bn ?? "",
      a.translation_en ?? "",
      a.tafsir_note_bn ?? "",
      a.tafsir_note_en ?? "",
      a.updated_at ?? "",
    ]),
    100
  );

  await batchUpsertPostgres(
    pgDb,
    `INSERT INTO ayah_translations (
       ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
     )`,
    `ON CONFLICT (ayah_id, source_slug) DO UPDATE SET
       surah_number = excluded.surah_number,
       ayah_number = excluded.ayah_number,
       verse_key = excluded.verse_key,
       language = excluded.language,
       translation_text = excluded.translation_text,
       updated_at = excluded.updated_at`,
    8,
    transRows.map((t) => [
      t.ayah_id,
      t.surah_number,
      t.ayah_number,
      t.verse_key,
      t.source_slug,
      t.language === "en" ? "en" : "bn",
      t.translation_text ?? "",
      t.updated_at ?? "",
    ]),
    160
  );

  await pgDb.run("DELETE FROM ayah_words WHERE surah_number = ?", [surahNumber]);
  await batchUpsertPostgres(
    pgDb,
    `INSERT INTO ayah_words (
       ayah_id, surah_number, ayah_number, word_position,
       arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url, updated_at
     )`,
    `ON CONFLICT (ayah_id, word_position) DO UPDATE SET
       arabic_word = excluded.arabic_word,
       transliteration = excluded.transliteration,
       transliteration_bn = excluded.transliteration_bn,
       meaning_bn = excluded.meaning_bn,
       meaning_en = excluded.meaning_en,
       audio_url = excluded.audio_url,
       updated_at = excluded.updated_at`,
    11,
    wordRows.map((w) => [
      w.ayah_id,
      w.surah_number,
      w.ayah_number,
      w.word_position,
      w.arabic_word,
      w.transliteration ?? "",
      w.transliteration_bn ?? "",
      w.meaning_bn ?? "",
      w.meaning_en ?? "",
      w.audio_url ?? "",
      w.updated_at ?? "",
    ]),
    140
  );

  return {
    ayahs: ayahRows.length,
    translations: transRows.length,
    words: wordRows.length,
  };
}

export async function seedPgFullQuranFromD1(
  d1: D1Database,
  pgDb: HybridDb,
  options: { startSurah?: number; endSurah?: number } = {}
): Promise<{ surahs: number; ayahs: number; translations: number; words: number }> {
  if (!pgDb.isPostgres) return { surahs: 0, ayahs: 0, translations: 0, words: 0 };
  await ensurePgFullQuranSchema(pgDb);

  const startSurah = Math.max(1, Math.min(114, options.startSurah ?? 1));
  const endSurah = Math.max(startSurah, Math.min(114, options.endSurah ?? 114));

  let ayahs = 0;
  let translations = 0;
  let words = 0;
  for (let s = startSurah; s <= endSurah; s++) {
    const res = await syncSurahFullTablesToPostgres(d1, pgDb, s, { ensureSchema: false });
    ayahs += res.ayahs;
    translations += res.translations;
    words += res.words;
  }

  return { surahs: endSurah - startSurah + 1, ayahs, translations, words };
}

async function ensurePgQuranSearchReady(
  c: Context<AppEnv>,
  pgDb: HybridDb
): Promise<boolean> {
  if (Date.now() - pgSearchVerifiedAt < PG_SEARCH_VERIFY_TTL_MS) {
    return true;
  }
  try {
    const countRow = await pgDb
      .first<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM quran_ayah_search`)
      .catch((err) => {
        if (isPgMissingTableError(err)) return null;
        throw err;
      });
    if (countRow && Number(countRow.cnt) >= 6236) {
      pgSearchVerifiedAt = Date.now();
      return true;
    }

    if (!pgSearchSeedPromise && c.env.ASSETS) {
      try {
        const ctx = c.executionCtx;
        const { openHyperdrivePostgresDirect } = await import("./hybrid-db");
        const directPg = openHyperdrivePostgresDirect(c.env);
        if (directPg) {
          pgSearchSeedPromise = (async () => {
            const seededRows = await directPg
              .all<{ surah_number: number }>(
                `SELECT surah_number FROM quran_ayah_search GROUP BY surah_number`
              )
              .catch(() => []);
            const present = new Set(seededRows.map((r) => Number(r.surah_number)));
            for (let s = 1; s <= 114; s++) {
              if (!present.has(s)) {
                await seedPgQuranSearchFromAssets(c, directPg, { startSurah: s, endSurah: s });
              }
            }
          })()
            .catch(() => undefined)
            .finally(async () => {
              pgSearchSeedPromise = null;
              await directPg.close().catch(() => {});
            });
          ctx.waitUntil(pgSearchSeedPromise);
        }
      } catch {
        // Skip background seed outside Workers ExecutionContext
      }
    }
    return false;
  } catch (err) {
    if (isPgAvailabilityError(err)) {
      markPgUnhealthy();
    }
    return false;
  }
}

export async function hybridSearchAyahs(
  c: Context<AppEnv>,
  opts: {
    rawQuery: string;
    isArabicQuery: boolean;
    ftsTokens: string[];
    shortTokens: string[];
    ftsPhrase: string;
  }
): Promise<unknown[] | null> {
  const pgDb = getPgDbIfHybrid(c);
  if (!pgDb || !(await ensurePgQuranSearchReady(c, pgDb))) {
    return null;
  }

  try {
    const runPgSearchWhere = async (whereSql: string, binds: string[]) => {
      const rows = await pgDb.all<{
        ayah_id: number;
        surah_number: number;
        ayah_number: number;
        verse_key: string;
        arabic_text: string;
        transliteration: string;
        transliteration_bn: string;
        translation_bn: string;
        translation_en: string;
        updated_at: string;
      }>(
        `SELECT ayah_id AS id, surah_number, ayah_number, verse_key, arabic_text,
                transliteration, transliteration_bn, translation_bn, translation_en, updated_at
         FROM quran_ayah_search
         WHERE ${whereSql}
         ORDER BY CASE WHEN verse_key = ? THEN 0 ELSE 1 END, surah_number ASC, ayah_number ASC
         LIMIT 30`,
        [...binds, opts.rawQuery]
      );

      const surahList = (await getStaticSurahIndex(c)) ?? [];
      const surahByNum = new Map(surahList.map((s) => [s.surah_number, s]));
      return rows.map((row) => {
        const s = surahByNum.get(row.surah_number);
        return {
          ...row,
          surah_name_simple: s?.name_simple ?? "",
          surah_name_bengali: s?.name_bengali ?? "",
          surah_name_arabic: s?.name_arabic ?? "",
        };
      });
    };

    if (opts.isArabicQuery) {
      if (opts.ftsTokens.length > 0) {
        const whereParts = [
          ...opts.ftsTokens.map(() => "search_text ILIKE ?"),
          ...opts.shortTokens.map(() => "(' ' || search_text || ' ') ILIKE ?"),
        ];
        const binds = [
          ...opts.ftsTokens.map((t) => `%${t}%`),
          ...opts.shortTokens.map((t) => `% ${t} %`),
        ];
        return await runPgSearchWhere(whereParts.join(" AND "), binds);
      }
      if (opts.shortTokens.length > 0) {
        const exactRows = await runPgSearchWhere(
          opts.shortTokens.map(() => "(' ' || search_text || ' ') ILIKE ?").join(" AND "),
          opts.shortTokens.map((t) => `% ${t} %`)
        );
        if (exactRows.length > 0 || opts.shortTokens.length > 1) {
          return exactRows;
        }
        return await runPgSearchWhere("search_text ILIKE ?", [
          `%${opts.shortTokens[0].slice(0, 12)}%`,
        ]);
      }
      return [];
    }

    if (!opts.isArabicQuery) {
      const tokens = (
        opts.ftsTokens.length > 0 ? opts.ftsTokens : tokenizeNonArabicAyahQuery(opts.ftsPhrase)
      )
        .filter((tok) => tok.length >= 2)
        .slice(0, 8);
      if (tokens.length === 0) {
        return [];
      }

      const whereParts: string[] = [];
      const binds: string[] = [];
      for (const token of tokens) {
        const variants = expandSearchTokenVariants(token)
          .map((v) => v.trim())
          .filter((v) => v.length >= 2);
        if (variants.length === 0) continue;
        if (variants.length === 1) {
          whereParts.push("search_text ILIKE ?");
          binds.push(`%${variants[0]}%`);
        } else {
          whereParts.push(`(${variants.map(() => "search_text ILIKE ?").join(" OR ")})`);
          for (const v of variants) {
            binds.push(`%${v}%`);
          }
        }
      }
      if (whereParts.length === 0) {
        return [];
      }

      const foldedPhrase = foldLatinSearchDiacritics(
        normalizeBengaliAndUnicodeSearch(opts.ftsPhrase)
      );
      const rows = await pgDb.all<{
        ayah_id: number;
        surah_number: number;
        ayah_number: number;
        verse_key: string;
        arabic_text: string;
        transliteration: string;
        transliteration_bn: string;
        translation_bn: string;
        translation_en: string;
        updated_at: string;
      }>(
        `SELECT ayah_id AS id, surah_number, ayah_number, verse_key, arabic_text,
                transliteration, transliteration_bn, translation_bn, translation_en, updated_at
         FROM quran_ayah_search
         WHERE ${whereParts.join(" AND ")}
         ORDER BY
           CASE
             WHEN verse_key = ? THEN 0
             WHEN search_text ILIKE ? THEN 1
             ELSE 2
           END,
           surah_number ASC,
           ayah_number ASC
         LIMIT 30`,
        [...binds, opts.rawQuery, `%${foldedPhrase || opts.ftsPhrase}%`]
      );

      const surahList = (await getStaticSurahIndex(c)) ?? [];
      const surahByNum = new Map(surahList.map((s) => [s.surah_number, s]));
      return rows.map((row) => {
        const s = surahByNum.get(row.surah_number);
        return {
          ...row,
          surah_name_simple: s?.name_simple ?? "",
          surah_name_bengali: s?.name_bengali ?? "",
          surah_name_arabic: s?.name_arabic ?? "",
        };
      });
    }
    return [];
  } catch (err) {
    if (!isPgAvailabilityError(err)) throw err;
    markPgUnhealthy();
    return null;
  }
}
