import type { Context } from "hono";
import type { AyahWord, Surah, TranslationSource } from "../../shared/types";
import type { AppEnv } from "./auth";
import { isD1QuotaError } from "./comments";
import { getCommunityDb, type HybridDb, isHybridPostgresEnabled } from "./hybrid-db";
import {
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
let pgIsolateSources: { sources: TranslationSource[]; expiresAt: number } | null = null;
let pgIsolateFlags: { flags: Map<number, SurahOverlayFlagRow>; expiresAt: number } | null = null;
let pgIsolateStats: { stats: QuranStatsSnapshot; expiresAt: number } | null = null;
let pgIsolateEditedSurahs: { surahs: Map<number, Surah>; expiresAt: number } | null = null;

export function clearPostgresOverlayIsolateCache(): void {
  pgOverlayMetaVerifiedAt = 0;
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
): Promise<void> {
  if (!isHybridPostgresEnabled(c.env)) return;
  try {
    const pgDb = getCommunityDb(c);
    if (!pgDb.isPostgres) return;
    await ensureQuranOverlayPostgresReady(c.env.DB, pgDb);
    await syncQuranOverlaysFromD1ToPostgres(c.env.DB, pgDb, {
      surahNumber,
      ensureSchema: false,
    });
  } catch (err) {
    console.warn("Incremental Supabase Quran overlay sync warning:", err);
  }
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
  if (!isHybridPostgresEnabled(c.env)) return null;
  const db = getCommunityDb(c);
  return db.isPostgres ? db : null;
}

export async function hybridLoadTranslationSources(c: Context<AppEnv>): Promise<TranslationSource[]> {
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    if (pgIsolateSources && Date.now() < pgIsolateSources.expiresAt) {
      return pgIsolateSources.sources;
    }
    const rows = await pgDb.all<TranslationSource>(
      `SELECT slug, external_resource_id, language, name_bn, name_en,
              author_bn, author_en, is_default, is_active, sort_order
       FROM translation_sources
       WHERE is_active = 1
       ORDER BY language ASC, sort_order ASC, slug ASC`
    );
    pgIsolateSources = { sources: rows, expiresAt: Date.now() + PG_ISOLATE_CACHE_TTL_MS };
    return rows;
  }

  return loadActiveTranslationSources(c.env.DB);
}

export async function hybridLoadQuranStats(c: Context<AppEnv>): Promise<QuranStatsSnapshot> {
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    if (pgIsolateStats && Date.now() < pgIsolateStats.expiresAt) {
      return pgIsolateStats.stats;
    }
    const row = await pgDb.first<QuranStatsSnapshot>(
      `SELECT total_surahs, loaded_surahs, total_ayahs, total_translations, total_words
       FROM quran_overlay_meta WHERE id = 1`
    );
    if (row && row.total_ayahs > 0) {
      pgIsolateStats = { stats: row, expiresAt: Date.now() + PG_ISOLATE_CACHE_TTL_MS };
      return row;
    }
  }

  return loadQuranStats(c.env.DB);
}

export async function hybridLoadOverlayFlagsMap(
  c: Context<AppEnv>
): Promise<Map<number, SurahOverlayFlagRow> | null> {
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    if (pgIsolateFlags && Date.now() < pgIsolateFlags.expiresAt) {
      return pgIsolateFlags.flags;
    }
    const rows = await pgDb.all<SurahOverlayFlagRow>(
      `SELECT surah_number, has_custom_translations, has_edited_ayahs, has_full_edits
       FROM quran_surah_overlay_flags`
    );
    const map = new Map<number, SurahOverlayFlagRow>();
    for (const r of rows) map.set(r.surah_number, r);
    pgIsolateFlags = { flags: map, expiresAt: Date.now() + PG_ISOLATE_CACHE_TTL_MS };
    return map;
  }

  try {
    return await loadOverlayFlagsMap(c.env.DB);
  } catch (err) {
    if (isD1QuotaError(err)) return new Map();
    throw err;
  }
}

export async function hybridLoadEditedSurahMetaMap(
  c: Context<AppEnv>
): Promise<Map<number, Surah> | null> {
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    if (pgIsolateEditedSurahs && Date.now() < pgIsolateEditedSurahs.expiresAt) {
      return pgIsolateEditedSurahs.surahs;
    }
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
  }

  return null;
}

export async function hybridLoadSurahOverlay(
  c: Context<AppEnv>,
  surahNumber: number,
  options: { staticSurah?: Surah | null } = {}
): Promise<SurahOverlayPayload> {
  const pgDb = getPgDbIfHybrid(c);
  if (pgDb && (await ensureQuranOverlayPostgresReady(c.env.DB, pgDb))) {
    const [flagsMap, translationSources, editedSurahMap] = await Promise.all([
      hybridLoadOverlayFlagsMap(c),
      hybridLoadTranslationSources(c),
      hybridLoadEditedSurahMetaMap(c),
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
    const placeholders = verseKeys.map(() => "?").join(", ");
    return pgDb.all<{ verse_key: string; source_slug: string; translation_text: string }>(
      `SELECT verse_key, source_slug, translation_text
       FROM quran_custom_translations
       WHERE verse_key IN (${placeholders})`,
      verseKeys
    );
  }

  try {
    return await loadCustomTranslationsByVerseKeys(c.env.DB, verseKeys);
  } catch (err) {
    if (isD1QuotaError(err)) return [];
    throw err;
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
    const [customTransRows, recentTransRows, editedAyahRows, sources] = await Promise.all([
      pgDb
        .all<NotificationTransRow>(
          `SELECT surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
           FROM quran_custom_translations
           WHERE TRIM(translation_text) <> ''
           ORDER BY updated_at DESC
           LIMIT 80`
        )
        .catch(() => []),
      pgDb
        .all<NotificationTransRow>(
          `SELECT surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
           FROM quran_edited_translations
           WHERE TRIM(translation_text) <> ''
           ORDER BY updated_at DESC
           LIMIT 80`
        )
        .catch(() => []),
      pgDb
        .all<NotificationAyahRow>(
          `SELECT surah_number, ayah_number, verse_key, translation_bn, translation_en,
                  tafsir_note_bn, tafsir_note_en, updated_at
           FROM quran_edited_ayahs
           ORDER BY updated_at DESC
           LIMIT 50`
        )
        .catch(() => []),
      hybridLoadTranslationSources(c).catch(() => []),
    ]);

    return { customTransRows, recentTransRows, editedAyahRows, sources };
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
