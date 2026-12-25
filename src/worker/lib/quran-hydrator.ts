import { buildArabicSearchIndexForms } from "../../shared/arabic-normalize";
import {
  foldLatinSearchDiacritics,
  normalizeBengaliAndUnicodeSearch,
} from "../../shared/quran-search";
import { latinToBengaliPronunciation, stripHtmlFootnotes } from "../../shared/transliteration";
import type {
  Ayah,
  AyahTranslation,
  AyahWord,
  Surah,
  TranslationSource,
} from "../../shared/types";

interface ApiWord {
  position: number;
  char_type_name: string;
  text_uthmani?: string;
  text?: string;
  audio_url?: string | null;
  translation?: { text?: string };
  transliteration?: { text?: string | null };
}

interface ApiVerse {
  verse_number: number;
  verse_key: string;
  juz_number?: number;
  page_number?: number;
  text_uthmani: string;
  words?: ApiWord[];
  translations?: Array<{ resource_id: number; text: string }>;
}

interface ApiChapterResponse {
  verses?: ApiVerse[];
  pagination?: { next_page?: number | null };
}

interface RawAyahTranslationRow extends AyahTranslation {
  ayah_id: number;
  ayah_number: number;
}

export function isMissingTableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes("no such table");
}

const META_ISOLATE_TTL_MS = 60 * 60 * 1000;
let isolateSourcesCache: { sources: TranslationSource[]; expiresAt: number } | null = null;

export async function loadActiveTranslationSources(
  db: D1Database
): Promise<TranslationSource[]> {
  if (isolateSourcesCache && Date.now() < isolateSourcesCache.expiresAt) {
    return isolateSourcesCache.sources;
  }

  try {
    const { results } = await db
      .prepare(
        `SELECT slug, external_resource_id, language, name_bn, name_en,
                author_bn, author_en, is_default, is_active, sort_order
         FROM translation_sources
         WHERE is_active = 1
         ORDER BY language ASC, sort_order ASC, slug ASC`
      )
      .all<TranslationSource>();
    isolateSourcesCache = {
      sources: results,
      expiresAt: Date.now() + META_ISOLATE_TTL_MS,
    };
    return results;
  } catch (err) {
    if (isMissingTableError(err)) return [];
    throw err;
  }
}

export function buildFallbackTranslationsForAyah(
  ayah: Pick<Ayah, "translation_bn" | "translation_en">,
  existing: AyahTranslation[],
  sources: TranslationSource[]
): AyahTranslation[] {
  const bySlug = new Map(existing.map((t) => [t.source_slug, t]));

  const primaryBn = sources.find((s) => s.slug === "taisirul") ??
    sources.find((s) => s.language === "bn" && s.external_resource_id !== null) ?? {
      slug: "taisirul",
      language: "bn" as const,
      name_bn: "তায়সীরুল কুরআন",
      name_en: "Taisirul Quran",
      author_bn: "তাওহীদ পাবলিকেশন",
      author_en: "Tawheed Publication",
      is_default: 1,
      is_active: 1,
      sort_order: 1,
    };
  if (ayah.translation_bn && !bySlug.has(primaryBn.slug)) {
    bySlug.set(primaryBn.slug, {
      source_slug: primaryBn.slug,
      language: "bn",
      name_bn: primaryBn.name_bn,
      name_en: primaryBn.name_en,
      author_bn: primaryBn.author_bn,
      author_en: primaryBn.author_en,
      translation_text: ayah.translation_bn,
    });
  }

  const primaryEn = sources.find((s) => s.slug === "saheeh") ??
    sources.find((s) => s.language === "en" && s.external_resource_id !== null) ?? {
      slug: "saheeh",
      language: "en" as const,
      name_bn: "সহীহ ইন্টারন্যাশনাল",
      name_en: "Saheeh International",
      author_bn: "সহীহ ইন্টারন্যাশনাল",
      author_en: "Saheeh International",
      is_default: 1,
      is_active: 1,
      sort_order: 1,
    };
  if (ayah.translation_en && !bySlug.has(primaryEn.slug)) {
    bySlug.set(primaryEn.slug, {
      source_slug: primaryEn.slug,
      language: "en",
      name_bn: primaryEn.name_bn,
      name_en: primaryEn.name_en,
      author_bn: primaryEn.author_bn,
      author_en: primaryEn.author_en,
      translation_text: ayah.translation_en,
    });
  }

  const orderIndex = new Map(
    sources.map((s, idx) => [`${s.language}:${s.slug}`, idx])
  );
  return Array.from(bySlug.values()).sort((a, b) => {
    const ia = orderIndex.get(`${a.language}:${a.source_slug}`) ?? 999;
    const ib = orderIndex.get(`${b.language}:${b.source_slug}`) ?? 999;
    return ia - ib;
  });
}

export async function loadSurahWithAyahs(
  db: D1Database,
  surahNumber: number
): Promise<{ surah: Surah | null; ayahs: Ayah[]; translation_sources: TranslationSource[] }> {
  const [surah, translationSources] = await Promise.all([
    db
      .prepare("SELECT * FROM surahs WHERE surah_number = ?")
      .bind(surahNumber)
      .first<Surah>(),
    loadActiveTranslationSources(db),
  ]);

  if (!surah) {
    return { surah: null, ayahs: [], translation_sources: translationSources };
  }

  const [{ results: ayahRows }, { results: wordRows }, translationRows] =
    await Promise.all([
      db
        .prepare(
          `SELECT id, surah_number, ayah_number, verse_key, juz_number, page_number,
                  arabic_text, transliteration, transliteration_bn, translation_bn,
                  translation_en, tafsir_note_bn, tafsir_note_en, updated_at
           FROM ayahs
           WHERE surah_number = ?
           ORDER BY ayah_number ASC`
        )
        .bind(surahNumber)
        .all<Ayah>(),
      db
        .prepare(
          `SELECT id, ayah_id, surah_number, ayah_number, word_position,
                  arabic_word, transliteration, transliteration_bn,
                  meaning_bn, meaning_en, audio_url, updated_at
           FROM ayah_words
           WHERE surah_number = ?
           ORDER BY ayah_number ASC, word_position ASC`
        )
        .bind(surahNumber)
        .all<AyahWord>(),
      db
        .prepare(
          `SELECT at.ayah_id, at.ayah_number, at.source_slug, at.language,
                  ts.name_bn, ts.name_en, ts.author_bn, ts.author_en, at.translation_text
           FROM ayah_translations at
           JOIN translation_sources ts ON ts.slug = at.source_slug
           WHERE at.surah_number = ? AND ts.is_active = 1 AND TRIM(at.translation_text) <> ''
           ORDER BY at.ayah_number ASC, ts.language ASC, ts.sort_order ASC`
        )
        .bind(surahNumber)
        .all<RawAyahTranslationRow>()
        .then((r) => r.results)
        .catch((err) => {
          if (isMissingTableError(err)) return [] as RawAyahTranslationRow[];
          throw err;
        }),
    ]);

  const wordsByAyahNumber = new Map<number, AyahWord[]>();
  for (const w of wordRows) {
    const list = wordsByAyahNumber.get(w.ayah_number);
    if (list) list.push(w);
    else wordsByAyahNumber.set(w.ayah_number, [w]);
  }

  const translationsByAyahNumber = new Map<number, AyahTranslation[]>();
  for (const row of translationRows) {
    const item: AyahTranslation = {
      source_slug: row.source_slug,
      language: row.language,
      name_bn: row.name_bn,
      name_en: row.name_en,
      author_bn: row.author_bn,
      author_en: row.author_en,
      translation_text: row.translation_text,
    };
    const list = translationsByAyahNumber.get(row.ayah_number);
    if (list) list.push(item);
    else translationsByAyahNumber.set(row.ayah_number, [item]);
  }

  const ayahs = ayahRows.map((a) => ({
    ...a,
    words: wordsByAyahNumber.get(a.ayah_number) ?? [],
    translations: buildFallbackTranslationsForAyah(
      a,
      translationsByAyahNumber.get(a.ayah_number) ?? [],
      translationSources
    ),
  }));

  return { surah, ayahs, translation_sources: translationSources };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 15000): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Upstream API returned ${res.status}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

function buildMultiRowInserts(
  db: D1Database,
  prefix: string,
  suffix: string,
  colsPerRow: number,
  rows: Array<Array<string | number>>,
  maxRowsPerStmt = 9
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  const rowPlaceholder = `(${Array(colsPerRow).fill("?").join(", ")})`;
  for (let i = 0; i < rows.length; i += maxRowsPerStmt) {
    const slice = rows.slice(i, i + maxRowsPerStmt);
    const valuesSql = slice.map(() => rowPlaceholder).join(", ");
    const params: Array<string | number> = [];
    for (const r of slice) params.push(...r);
    stmts.push(db.prepare(`${prefix} VALUES ${valuesSql} ${suffix}`).bind(...params));
  }
  return stmts;
}

/**
 * Admin maintenance helper: Fetches an entire Surah from api.quran.com/api/v4
 * and persists its Ayahs, multiple Bengali/English translations, and Word-by-Word
 * records into Cloudflare D1 in compact multi-row D1 batches (stays fast & within subrequest limits).
 */
export async function hydrateSurahIntoDb(
  db: D1Database,
  surahNumber: number,
  options: { overwrite?: boolean } = {}
): Promise<{ importedAyahs: number; importedWords: number; importedTranslations: number }> {
  const sources = await loadActiveTranslationSources(db);
  const resourceIds = sources
    .map((s) => s.external_resource_id)
    .filter((id): id is number => typeof id === "number" && id > 0);
  const translationsParam = resourceIds.length > 0 ? resourceIds.join(",") : "161,20";

  const bnVerses: ApiVerse[] = [];
  const enVersesMap = new Map<string, ApiVerse>();

  let page = 1;
  while (page <= 20) {
    const [bnData, enData] = await Promise.all([
      fetchJsonWithTimeout<ApiChapterResponse>(
        `https://api.quran.com/api/v4/verses/by_chapter/${surahNumber}?words=true&language=bn&translations=${translationsParam}&per_page=50&page=${page}&fields=text_uthmani,verse_key,verse_number,page_number,juz_number&word_fields=text_uthmani,transliteration,translation`
      ),
      fetchJsonWithTimeout<ApiChapterResponse>(
        `https://api.quran.com/api/v4/verses/by_chapter/${surahNumber}?words=true&language=en&per_page=50&page=${page}&fields=verse_key&word_fields=text_uthmani,transliteration,translation`
      ),
    ]);

    bnVerses.push(...(bnData.verses ?? []));
    for (const v of enData.verses ?? []) {
      enVersesMap.set(v.verse_key, v);
    }

    const nextPage = bnData.pagination?.next_page;
    if (!nextPage) break;
    page = nextPage;
  }

  if (bnVerses.length === 0) {
    return { importedAyahs: 0, importedWords: 0, importedTranslations: 0 };
  }

  // Build multi-row Ayah upserts (10 params/row * 9 rows = 90 bound params <= D1's 100 param limit)
  const ayahRowsInput: Array<Array<string | number>> = [];
  for (const v of bnVerses) {
    const words = (v.words ?? []).filter((w) => w.char_type_name === "word");
    const translit = words
      .map((w) => w.transliteration?.text ?? "")
      .filter(Boolean)
      .join(" ");
    const translitBn = latinToBengaliPronunciation(translit);
    const bnTrans = stripHtmlFootnotes(
      v.translations?.find((t) => t.resource_id === 161)?.text ?? ""
    );
    const enTrans = stripHtmlFootnotes(
      v.translations?.find((t) => t.resource_id === 20)?.text ?? ""
    );

    ayahRowsInput.push([
      surahNumber,
      v.verse_number,
      v.verse_key,
      v.juz_number ?? 1,
      v.page_number ?? 1,
      v.text_uthmani,
      translit,
      translitBn,
      bnTrans,
      enTrans,
    ]);
  }

  const ayahStmts = buildMultiRowInserts(
    db,
    options.overwrite
      ? "INSERT INTO ayahs (surah_number, ayah_number, verse_key, juz_number, page_number, arabic_text, transliteration, transliteration_bn, translation_bn, translation_en)"
      : "INSERT OR IGNORE INTO ayahs (surah_number, ayah_number, verse_key, juz_number, page_number, arabic_text, transliteration, transliteration_bn, translation_bn, translation_en)",
    options.overwrite
      ? `ON CONFLICT(verse_key) DO UPDATE SET
           juz_number = excluded.juz_number,
           page_number = excluded.page_number,
           arabic_text = excluded.arabic_text,
           transliteration = excluded.transliteration,
           transliteration_bn = excluded.transliteration_bn,
           translation_bn = excluded.translation_bn,
           translation_en = excluded.translation_en,
           updated_at = datetime('now')`
      : "",
    10,
    ayahRowsInput,
    9
  );

  for (let i = 0; i < ayahStmts.length; i += 40) {
    await db.batch(ayahStmts.slice(i, i + 40));
  }

  const { results: insertedAyahs } = await db
    .prepare("SELECT id, ayah_number, verse_key FROM ayahs WHERE surah_number = ?")
    .bind(surahNumber)
    .all<{ id: number; ayah_number: number; verse_key: string }>();

  const ayahIdByVerseKey = new Map(insertedAyahs.map((a) => [a.verse_key, a.id]));
  const sourceByResourceId = new Map(
    sources
      .filter((s) => typeof s.external_resource_id === "number")
      .map((s) => [s.external_resource_id as number, s])
  );

  const transRowsInput: Array<Array<string | number>> = [];
  const editorialPlaceholderRowsInput: Array<Array<string | number>> = [];
  const editorialSources = sources.filter((s) => s.external_resource_id == null);
  const wordRowsInput: Array<Array<string | number>> = [];

  for (const v of bnVerses) {
    const ayahId = ayahIdByVerseKey.get(v.verse_key);
    if (!ayahId) continue;

    for (const src of editorialSources) {
      editorialPlaceholderRowsInput.push([
        ayahId,
        surahNumber,
        v.verse_number,
        v.verse_key,
        src.slug,
        src.language,
        "",
      ]);
    }

    for (const tr of v.translations ?? []) {
      const src = sourceByResourceId.get(tr.resource_id);
      if (!src) continue;
      const cleanText = stripHtmlFootnotes(tr.text ?? "");
      if (!cleanText) continue;

      transRowsInput.push([
        ayahId,
        surahNumber,
        v.verse_number,
        v.verse_key,
        src.slug,
        src.language,
        cleanText,
      ]);
    }

    const enV = enVersesMap.get(v.verse_key);
    const enWordsMap = new Map((enV?.words ?? []).map((w) => [w.position, w]));
    const words = (v.words ?? []).filter((w) => w.char_type_name === "word");

    for (let idx = 0; idx < words.length; idx++) {
      const w = words[idx];
      const pos = w.position || idx + 1;
      const enW = enWordsMap.get(pos);
      const wTranslit = w.transliteration?.text ?? "";
      const wTranslitBn = latinToBengaliPronunciation(wTranslit);
      const wMeaningBn = w.translation?.text ?? "";
      const wMeaningEn = enW?.translation?.text ?? "";
      const canonicalAudioPath = `wbw/${String(surahNumber).padStart(3, "0")}_${String(
        v.verse_number
      ).padStart(3, "0")}_${String(pos).padStart(3, "0")}.mp3`;
      const wAudio = w.audio_url ? `https://audio.qurancdn.com/${canonicalAudioPath}` : "";

      wordRowsInput.push([
        ayahId,
        surahNumber,
        v.verse_number,
        pos,
        w.text_uthmani ?? w.text ?? "",
        wTranslit,
        wTranslitBn,
        wMeaningBn,
        wMeaningEn,
        wAudio,
      ]);
    }
  }

  const transStmts = buildMultiRowInserts(
    db,
    options.overwrite
      ? "INSERT INTO ayah_translations (ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text)"
      : "INSERT OR IGNORE INTO ayah_translations (ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text)",
    options.overwrite
      ? `ON CONFLICT(ayah_id, source_slug) DO UPDATE SET
           translation_text = excluded.translation_text,
           updated_at = datetime('now')`
      : "",
    7,
    transRowsInput,
    12
  );

  const wordStmts = buildMultiRowInserts(
    db,
    options.overwrite
      ? "INSERT INTO ayah_words (ayah_id, surah_number, ayah_number, word_position, arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url)"
      : "INSERT OR IGNORE INTO ayah_words (ayah_id, surah_number, ayah_number, word_position, arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url)",
    options.overwrite
      ? `ON CONFLICT(ayah_id, word_position) DO UPDATE SET
           arabic_word = excluded.arabic_word,
           transliteration = excluded.transliteration,
           transliteration_bn = excluded.transliteration_bn,
           meaning_bn = excluded.meaning_bn,
           meaning_en = excluded.meaning_en,
           audio_url = excluded.audio_url,
           updated_at = datetime('now')`
      : "",
    10,
    wordRowsInput,
    9
  );

  const editorialPlaceholderStmts = buildMultiRowInserts(
    db,
    "INSERT OR IGNORE INTO ayah_translations (ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text)",
    "",
    7,
    editorialPlaceholderRowsInput,
    12
  );

  for (let i = 0; i < transStmts.length; i += 50) {
    await db.batch(transStmts.slice(i, i + 50));
  }

  for (let i = 0; i < editorialPlaceholderStmts.length; i += 50) {
    await db.batch(editorialPlaceholderStmts.slice(i, i + 50));
  }

  for (let i = 0; i < wordStmts.length; i += 50) {
    await db.batch(wordStmts.slice(i, i + 50));
  }

  return {
    importedAyahs: bnVerses.length,
    importedWords: wordRowsInput.length,
    importedTranslations: transRowsInput.length,
  };
}

export interface QuranStatsSnapshot {
  total_surahs: number;
  loaded_surahs: number;
  total_ayahs: number;
  total_translations: number;
  total_words: number;
}

export interface SurahOverlayFlagRow {
  surah_number: number;
  has_custom_translations: number;
  has_edited_ayahs: number;
  has_full_edits: number;
  updated_at?: string;
}

export interface CustomTranslationRowInput {
  ayah_id: number;
  surah_number: number;
  ayah_number: number;
  verse_key: string;
  source_slug: string;
  language: "bn" | "en";
  translation_text: string;
}

const STATS_ISOLATE_TTL_MS = 60 * 60 * 1000;
export const STATIC_SURAH_CUTOFF = "2026-12-06 01:02:00";
const DEFAULT_QURAN_STATS: QuranStatsSnapshot = {
  total_surahs: 114,
  loaded_surahs: 114,
  total_ayahs: 6236,
  total_translations: 62360,
  total_words: 77429,
};
let isolateStatsCache: { stats: QuranStatsSnapshot; expiresAt: number } | null = null;
let isolateOverlayFlagsCache: {
  flags: Map<number, SurahOverlayFlagRow>;
  expiresAt: number;
} | null = null;

export function clearIsolateStatsCache(): void {
  isolateStatsCache = null;
  isolateSourcesCache = null;
  isolateOverlayFlagsCache = null;
}

/**
 * Reads the tiny overlay flag table (<= 114 rows, ~3 rows in production) once per isolate hour,
 * or bypasses isolate cache when checking overlay freshness.
 * Returns null if migration 0012 has not been applied yet.
 */
export async function loadOverlayFlagsMap(
  db: D1Database,
  options: { bypassIsolateCache?: boolean } = {}
): Promise<Map<number, SurahOverlayFlagRow> | null> {
  if (!options.bypassIsolateCache && isolateOverlayFlagsCache && Date.now() < isolateOverlayFlagsCache.expiresAt) {
    return isolateOverlayFlagsCache.flags;
  }

  try {
    const { results } = await db
      .prepare(
        `SELECT surah_number, has_custom_translations, has_edited_ayahs, has_full_edits, updated_at
         FROM quran_surah_overlay_flags`
      )
      .all<SurahOverlayFlagRow>();
    const map = new Map<number, SurahOverlayFlagRow>();
    for (const row of results) {
      map.set(row.surah_number, row);
    }
    isolateOverlayFlagsCache = {
      flags: map,
      expiresAt: Date.now() + STATS_ISOLATE_TTL_MS,
    };
    return map;
  } catch (err) {
    if (isMissingTableError(err)) return null;
    throw err;
  }
}

export async function loadCustomTranslationsByVerseKeys(
  db: D1Database,
  verseKeys: string[]
): Promise<Array<{ verse_key: string; source_slug: string; translation_text: string }>> {
  if (verseKeys.length === 0) return [];
  const placeholders = verseKeys.map(() => "?").join(", ");
  try {
    const { results } = await db
      .prepare(
        `SELECT verse_key, source_slug, translation_text
         FROM quran_custom_translations
         WHERE verse_key IN (${placeholders})`
      )
      .bind(...verseKeys)
      .all<{ verse_key: string; source_slug: string; translation_text: string }>();
    return results;
  } catch (err) {
    if (!isMissingTableError(err)) throw err;
    const { results } = await db
      .prepare(
        `SELECT verse_key, source_slug, translation_text
         FROM ayah_translations
         WHERE verse_key IN (${placeholders})
           AND source_slug IN ('amilus_bn', 'amilus_en')
           AND TRIM(translation_text) <> ''`
      )
      .bind(...verseKeys)
      .all<{ verse_key: string; source_slug: string; translation_text: string }>();
    return results;
  }
}

export async function upsertCustomTranslationOverlayRows(
  db: D1Database,
  rows: CustomTranslationRowInput[]
): Promise<void> {
  if (rows.length === 0) return;
  try {
    const stmts = rows.map((row) => {
      const trimmed = row.translation_text.trim();
      if (!trimmed) {
        return db
          .prepare("DELETE FROM quran_custom_translations WHERE ayah_id = ? AND source_slug = ?")
          .bind(row.ayah_id, row.source_slug);
      }
      return db
        .prepare(
          `INSERT INTO quran_custom_translations (
             ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(ayah_id, source_slug) DO UPDATE SET
             translation_text = excluded.translation_text,
             updated_at = datetime('now')`
        )
        .bind(
          row.ayah_id,
          row.surah_number,
          row.ayah_number,
          row.verse_key,
          row.source_slug,
          row.language,
          trimmed
        );
    });
    for (let i = 0; i < stmts.length; i += 40) {
      await db.batch(stmts.slice(i, i + 40));
    }
  } catch (err) {
    if (!isIgnorableMaintenanceWriteError(err)) throw err;
  }
}

export async function resyncSurahCustomTranslationsFromDb(
  db: D1Database,
  surahNumber: number
): Promise<void> {
  try {
    await db
      .prepare("DELETE FROM quran_custom_translations WHERE surah_number = ?")
      .bind(surahNumber)
      .run();
    await db
      .prepare(
        `INSERT OR REPLACE INTO quran_custom_translations (
           ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text, updated_at
         )
         SELECT
           at.ayah_id,
           at.surah_number,
           at.ayah_number,
           at.verse_key,
           at.source_slug,
           at.language,
           at.translation_text,
           COALESCE(at.updated_at, datetime('now'))
         FROM ayah_translations at
         WHERE at.surah_number = ?
           AND at.source_slug IN (
             SELECT slug FROM translation_sources WHERE external_resource_id IS NULL
           )
           AND TRIM(at.translation_text) <> ''`
      )
      .bind(surahNumber)
      .run();
  } catch (err) {
    if (!isIgnorableMaintenanceWriteError(err)) throw err;
  }
}

export async function refreshSurahOverlayFlag(
  db: D1Database,
  surahNumber: number,
  options: {
    markEditedAyahs?: boolean;
    markFullEdits?: boolean;
    recomputeFromTables?: boolean;
  } = {}
): Promise<void> {
  try {
    const [existingFlag, hasCustomRow] = await Promise.all([
      db
        .prepare(
          "SELECT has_custom_translations, has_edited_ayahs, has_full_edits FROM quran_surah_overlay_flags WHERE surah_number = ?"
        )
        .bind(surahNumber)
        .first<{
          has_custom_translations: number;
          has_edited_ayahs: number;
          has_full_edits: number;
        }>(),
      db
        .prepare("SELECT 1 AS ok FROM quran_custom_translations WHERE surah_number = ? LIMIT 1")
        .bind(surahNumber)
        .first<{ ok: number }>(),
    ]);

    const hasCustom = hasCustomRow ? 1 : 0;
    let hasEditedAyahs = options.markEditedAyahs ? 1 : existingFlag?.has_edited_ayahs ?? 0;
    const hasFullEdits = options.markFullEdits ? 1 : existingFlag?.has_full_edits ?? 0;

    if (options.recomputeFromTables) {
      const editedRow = await db
        .prepare(
          `SELECT 1 AS ok FROM ayahs
           WHERE surah_number = ?
             AND (TRIM(COALESCE(tafsir_note_bn, '')) <> '' OR TRIM(COALESCE(tafsir_note_en, '')) <> '')
           LIMIT 1`
        )
        .bind(surahNumber)
        .first<{ ok: number }>();
      hasEditedAyahs = editedRow || existingFlag?.has_edited_ayahs === 1 ? 1 : 0;
    }

    if (hasCustom === 0 && hasEditedAyahs === 0 && hasFullEdits === 0) {
      await db
        .prepare("DELETE FROM quran_surah_overlay_flags WHERE surah_number = ?")
        .bind(surahNumber)
        .run();
    } else {
      await db
        .prepare(
          `INSERT INTO quran_surah_overlay_flags (
             surah_number, has_custom_translations, has_edited_ayahs, has_full_edits, updated_at
           ) VALUES (?, ?, ?, ?, datetime('now'))
           ON CONFLICT(surah_number) DO UPDATE SET
             has_custom_translations = excluded.has_custom_translations,
             has_edited_ayahs = excluded.has_edited_ayahs,
             has_full_edits = excluded.has_full_edits,
             updated_at = datetime('now')`
        )
        .bind(surahNumber, hasCustom, hasEditedAyahs, hasFullEdits)
        .run();
    }
    isolateOverlayFlagsCache = null;
  } catch (err) {
    if (!isIgnorableMaintenanceWriteError(err)) throw err;
  }
}

function isIgnorableMaintenanceWriteError(err: unknown): boolean {
  if (isMissingTableError(err)) return true;
  const msg = String(err instanceof Error ? err.message : err).toLowerCase();
  return /daily\s+row\s+(?:read|write)\s+limit|write\s+limit|read\s+limit|quota|code:\s*7500/i.test(msg);
}

/**
 * Computes and stores the lightweight `quran_stats_cache` snapshot without full-scanning
 * 62k+ `ayah_translations` or 77k+ `ayah_words` rows (uses O(1) B-tree MAX(id)).
 */
export async function refreshQuranStatsCache(db: D1Database): Promise<QuranStatsSnapshot> {
  const computed = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM surahs) AS total_surahs,
         (SELECT COUNT(DISTINCT surah_number) FROM ayahs) AS loaded_surahs,
         (SELECT COUNT(*) FROM ayahs) AS total_ayahs,
         (SELECT COALESCE(MAX(id), 0) FROM ayah_translations) AS total_translations,
         (SELECT COALESCE(MAX(id), 0) FROM ayah_words) AS total_words`
    )
    .first<QuranStatsSnapshot>()
    .catch(async (err) => {
      if (!isMissingTableError(err)) throw err;
      return db
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM surahs) AS total_surahs,
             (SELECT COUNT(DISTINCT surah_number) FROM ayahs) AS loaded_surahs,
             (SELECT COUNT(*) FROM ayahs) AS total_ayahs,
             0 AS total_translations,
             (SELECT COALESCE(MAX(id), 0) FROM ayah_words) AS total_words`
        )
        .first<QuranStatsSnapshot>();
    });

  const stats: QuranStatsSnapshot = computed ?? {
    total_surahs: 114,
    loaded_surahs: 0,
    total_ayahs: 0,
    total_translations: 0,
    total_words: 0,
  };

  isolateStatsCache = {
    stats,
    expiresAt: Date.now() + STATS_ISOLATE_TTL_MS,
  };

  try {
    await db
      .prepare(
        `INSERT OR REPLACE INTO quran_stats_cache (
           id, total_surahs, loaded_surahs, total_ayahs, total_translations, total_words, updated_at
         ) VALUES (1, ?, ?, ?, ?, ?, datetime('now'))`
      )
      .bind(
        stats.total_surahs,
        stats.loaded_surahs,
        stats.total_ayahs,
        stats.total_translations,
        stats.total_words
      )
      .run();
  } catch (err) {
    if (!isIgnorableMaintenanceWriteError(err)) throw err;
  }

  return stats;
}

/**
 * Reads the L1 isolate memo or 1-row `quran_stats_cache` snapshot (never triggers full-table scans on cache miss).
 */
export async function loadQuranStats(db: D1Database): Promise<QuranStatsSnapshot> {
  if (isolateStatsCache && Date.now() < isolateStatsCache.expiresAt) {
    return isolateStatsCache.stats;
  }

  try {
    const cached = await db
      .prepare(
        `SELECT total_surahs, loaded_surahs, total_ayahs, total_translations, total_words
         FROM quran_stats_cache WHERE id = 1`
      )
      .first<QuranStatsSnapshot>();
    if (cached && cached.total_ayahs > 0) {
      isolateStatsCache = {
        stats: cached,
        expiresAt: Date.now() + STATS_ISOLATE_TTL_MS,
      };
      return cached;
    }
  } catch (err) {
    if (!isIgnorableMaintenanceWriteError(err)) throw err;
  }

  isolateStatsCache = {
    stats: DEFAULT_QURAN_STATS,
    expiresAt: Date.now() + STATS_ISOLATE_TTL_MS,
  };
  return DEFAULT_QURAN_STATS;
}

export interface SurahOverlayPayload {
  surah: Surah | null;
  translation_sources: TranslationSource[];
  custom_translations: Array<{
    ayah_number: number;
    source_slug: string;
    language: "bn" | "en";
    translation_text: string;
  }>;
  edited_ayahs: Array<{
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
  }>;
  edited_words: AyahWord[] | null;
  has_full_edits: boolean;
}

/**
 * Loads ONLY lightweight custom D1 overlays (Amilus Salihat translations + Admin edits)
 * on top of static CDN Surah JSON, cutting Surah D1 reads by ~95-99%.
 */
export async function loadSurahOverlayFromD1(
  db: D1Database,
  surahNumber: number,
  options: { staticSurah?: Surah | null; bypassIsolateCache?: boolean } = {}
): Promise<SurahOverlayPayload> {
  const [flagsMap, translationSources] = await Promise.all([
    loadOverlayFlagsMap(db, { bypassIsolateCache: options.bypassIsolateCache }),
    loadActiveTranslationSources(db),
  ]);

  if (flagsMap !== null) {
    const flag = flagsMap.get(surahNumber);
    const needDbSurah = !options.staticSurah || Boolean(flag?.has_full_edits);
    const surah = needDbSurah
      ? await db.prepare("SELECT * FROM surahs WHERE surah_number = ?").bind(surahNumber).first<Surah>()
      : (options.staticSurah ?? null);

    if (!surah) {
      return {
        surah: null,
        translation_sources: translationSources,
        custom_translations: [],
        edited_ayahs: [],
        edited_words: null,
        has_full_edits: false,
      };
    }

    // Zero D1 scans on unedited Surahs (111+ out of 114 Surahs)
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
    const [customTransRes, editedTransRes, editedAyahsRes, editedWordsRes] = await Promise.all([
      flag.has_custom_translations === 1
        ? db
            .prepare(
              `SELECT ayah_number, source_slug, language, translation_text
               FROM quran_custom_translations
               WHERE surah_number = ?
               ORDER BY ayah_number ASC`
            )
            .bind(surahNumber)
            .all<{
              ayah_number: number;
              source_slug: string;
              language: "bn" | "en";
              translation_text: string;
            }>()
            .then((r) => r.results)
        : Promise.resolve([]),

      hasFullEdits
        ? db
            .prepare(
              `SELECT ayah_number, source_slug, language, translation_text
               FROM ayah_translations
               WHERE surah_number = ? AND updated_at >= ? AND TRIM(translation_text) <> ''
               ORDER BY ayah_number ASC`
            )
            .bind(surahNumber, STATIC_SURAH_CUTOFF)
            .all<{
              ayah_number: number;
              source_slug: string;
              language: "bn" | "en";
              translation_text: string;
            }>()
            .then((r) => r.results)
            .catch((err) => {
              if (isMissingTableError(err)) return [];
              throw err;
            })
        : Promise.resolve([]),

      flag.has_edited_ayahs === 1 || hasFullEdits
        ? Promise.all([
            db
              .prepare(
                `SELECT id, ayah_number, arabic_text, transliteration, transliteration_bn,
                        translation_bn, translation_en, tafsir_note_bn, tafsir_note_en, updated_at
                 FROM ayahs
                 WHERE surah_number = ? AND updated_at >= ?
                 ORDER BY ayah_number ASC`
              )
              .bind(surahNumber, STATIC_SURAH_CUTOFF)
              .all<{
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
              }>()
              .then((r) => r.results),
            db
              .prepare(
                `SELECT id, ayah_number, arabic_text, transliteration, transliteration_bn,
                        translation_bn, translation_en, tafsir_note_bn, tafsir_note_en, updated_at
                 FROM ayahs
                 WHERE surah_number = ?
                   AND (TRIM(COALESCE(tafsir_note_bn, '')) <> '' OR TRIM(COALESCE(tafsir_note_en, '')) <> '')
                 ORDER BY ayah_number ASC`
              )
              .bind(surahNumber)
              .all<{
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
              }>()
              .then((r) => r.results),
          ]).then(([recentRows, tafsirRows]) => {
            const byId = new Map<number, (typeof recentRows)[number]>();
            for (const row of recentRows) byId.set(row.id, row);
            for (const row of tafsirRows) byId.set(row.id, row);
            return Array.from(byId.values()).sort((a, b) => a.ayah_number - b.ayah_number);
          })
        : Promise.resolve([]),

      hasFullEdits
        ? db
            .prepare(
              `SELECT id, ayah_id, surah_number, ayah_number, word_position,
                      arabic_word, transliteration, transliteration_bn,
                      meaning_bn, meaning_en, audio_url, updated_at
               FROM ayah_words
               WHERE surah_number = ? AND updated_at >= ?
               ORDER BY ayah_number ASC, word_position ASC`
            )
            .bind(surahNumber, STATIC_SURAH_CUTOFF)
            .all<AyahWord>()
            .then((r) => r.results)
        : Promise.resolve(null),
    ]);

    const mergedCustomMap = new Map<string, (typeof customTransRes)[number]>();
    for (const row of editedTransRes) {
      mergedCustomMap.set(`${row.ayah_number}:${row.source_slug}`, row);
    }
    for (const row of customTransRes) {
      mergedCustomMap.set(`${row.ayah_number}:${row.source_slug}`, row);
    }

    return {
      surah,
      translation_sources: translationSources,
      custom_translations: Array.from(mergedCustomMap.values()),
      edited_ayahs: editedAyahsRes,
      edited_words: editedWordsRes,
      has_full_edits: hasFullEdits,
    };
  }

  // Legacy fallback only when migration 0012 tables do not yet exist
  const surah =
    options.staticSurah ??
    (await db.prepare("SELECT * FROM surahs WHERE surah_number = ?").bind(surahNumber).first<Surah>());

  if (!surah) {
    return {
      surah: null,
      translation_sources: translationSources,
      custom_translations: [],
      edited_ayahs: [],
      edited_words: null,
      has_full_edits: false,
    };
  }

  const hasFullEdits = Boolean(surah.updated_at && surah.updated_at >= STATIC_SURAH_CUTOFF);

  const [customTransRes, editedAyahsRes, editedWordsRes] = await Promise.all([
    db
      .prepare(
        hasFullEdits
          ? `SELECT ayah_number, source_slug, language, translation_text
             FROM ayah_translations
             WHERE surah_number = ? AND TRIM(translation_text) <> ''
             ORDER BY ayah_number ASC`
          : `SELECT ayah_number, source_slug, language, translation_text
             FROM ayah_translations
             WHERE surah_number = ?
               AND source_slug IN ('amilus_bn', 'amilus_en')
               AND TRIM(translation_text) <> ''
             ORDER BY ayah_number ASC`
      )
      .bind(surahNumber)
      .all<{
        ayah_number: number;
        source_slug: string;
        language: "bn" | "en";
        translation_text: string;
      }>()
      .then((r) => r.results)
      .catch((err) => {
        if (isMissingTableError(err)) return [];
        throw err;
      }),

    db
      .prepare(
        `SELECT id, ayah_number, arabic_text, transliteration, transliteration_bn,
                translation_bn, translation_en, tafsir_note_bn, tafsir_note_en, updated_at
         FROM ayahs
         WHERE surah_number = ?
           AND (TRIM(tafsir_note_bn) <> '' OR TRIM(tafsir_note_en) <> '' OR updated_at >= ?)
         ORDER BY ayah_number ASC`
      )
      .bind(surahNumber, STATIC_SURAH_CUTOFF)
      .all<{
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
      }>()
      .then((r) => r.results),

    hasFullEdits
      ? db
          .prepare(
            `SELECT id, ayah_id, surah_number, ayah_number, word_position,
                    arabic_word, transliteration, transliteration_bn,
                    meaning_bn, meaning_en, audio_url, updated_at
             FROM ayah_words
             WHERE surah_number = ? AND updated_at >= ?
             ORDER BY ayah_number ASC, word_position ASC`
          )
          .bind(surahNumber, STATIC_SURAH_CUTOFF)
          .all<AyahWord>()
          .then((r) => r.results)
      : Promise.resolve(null),
  ]);

  return {
    surah,
    translation_sources: translationSources,
    custom_translations: customTransRes,
    edited_ayahs: editedAyahsRes,
    edited_words: editedWordsRes,
    has_full_edits: hasFullEdits,
  };
}

export interface AyahFtsSourceRow {
  id: number;
  verse_key: string;
  arabic_text: string;
  transliteration: string;
  transliteration_bn: string;
  translation_bn: string;
  translation_en: string;
  extra_translations: string;
  words_arabic: string;
  words_text: string;
}

export const AYAH_FTS_SOURCE_SELECT = `
  SELECT
    a.id,
    a.verse_key,
    a.arabic_text,
    a.transliteration,
    a.transliteration_bn,
    a.translation_bn,
    a.translation_en,
    COALESCE((SELECT GROUP_CONCAT(t.translation_text, ' ') FROM ayah_translations t WHERE t.ayah_id = a.id), '') AS extra_translations,
    COALESCE((SELECT GROUP_CONCAT(w.arabic_word, ' ') FROM ayah_words w WHERE w.ayah_id = a.id), '') AS words_arabic,
    COALESCE((SELECT GROUP_CONCAT(w.arabic_word || ' ' || w.meaning_bn || ' ' || w.meaning_en, ' ') FROM ayah_words w WHERE w.ayah_id = a.id), '') AS words_text
  FROM ayahs a
`;

export function buildAyahFtsSearchText(row: AyahFtsSourceRow): string {
  const normalizedArabic = buildArabicSearchIndexForms(`${row.arabic_text} ${row.words_arabic}`);
  const cleanNonArabicParts = [
    row.transliteration,
    row.transliteration_bn,
    row.translation_bn,
    row.translation_en,
    row.extra_translations,
    row.words_text,
  ]
    .filter(Boolean)
    .map((part) => normalizeBengaliAndUnicodeSearch(stripHtmlFootnotes(part)));

  const cleanText = cleanNonArabicParts.join(" ").trim();
  const latinFolded = foldLatinSearchDiacritics(cleanText);

  return [
    row.verse_key,
    row.arabic_text,
    cleanText,
    latinFolded && latinFolded !== cleanText ? latinFolded : "",
    normalizedArabic,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Keeps the FTS5 trigram search index synced for an individual Ayah after Admin edits
 * using 1-row O(log N) rowid deletion instead of scanning all 6,236 FTS documents.
 */
export async function refreshAyahSearchEntry(db: D1Database, ayahId: number): Promise<void> {
  try {
    const delByRowId = await db
      .prepare("DELETE FROM ayah_search_fts WHERE rowid = ?")
      .bind(ayahId)
      .run();
    if (!delByRowId.meta?.changes) {
      await db.prepare("DELETE FROM ayah_search_fts WHERE ayah_id = ?").bind(ayahId).run();
    }
    const row = await db
      .prepare(`${AYAH_FTS_SOURCE_SELECT} WHERE a.id = ?`)
      .bind(ayahId)
      .first<AyahFtsSourceRow>();
    if (!row) return;
    await db
      .prepare("INSERT INTO ayah_search_fts (rowid, ayah_id, search_text) VALUES (?, ?, ?)")
      .bind(row.id, row.id, buildAyahFtsSearchText(row))
      .run();
  } catch (err) {
    if (!isIgnorableMaintenanceWriteError(err)) throw err;
  }
}

/**
 * Refreshes FTS5 trigram search entries for an entire Surah after Admin sync.
 */
export async function refreshSurahSearchEntries(db: D1Database, surahNumber: number): Promise<void> {
  try {
    await db
      .prepare("DELETE FROM ayah_search_fts WHERE rowid IN (SELECT id FROM ayahs WHERE surah_number = ?)")
      .bind(surahNumber)
      .run();
    const { results } = await db
      .prepare(`${AYAH_FTS_SOURCE_SELECT} WHERE a.surah_number = ?`)
      .bind(surahNumber)
      .all<AyahFtsSourceRow>();
    if (results.length === 0) return;

    const insertStmt = db.prepare(
      "INSERT INTO ayah_search_fts (rowid, ayah_id, search_text) VALUES (?, ?, ?)"
    );
    for (let i = 0; i < results.length; i += 100) {
      const chunk = results.slice(i, i + 100);
      await db.batch(
        chunk.map((row) => insertStmt.bind(row.id, row.id, buildAyahFtsSearchText(row)))
      );
    }
  } catch (err) {
    if (!isIgnorableMaintenanceWriteError(err)) throw err;
  }
}
