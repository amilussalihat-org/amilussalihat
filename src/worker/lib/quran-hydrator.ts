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

export async function loadActiveTranslationSources(
  db: D1Database
): Promise<TranslationSource[]> {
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

  const primaryBn = sources.find((s) => s.language === "bn" && s.is_default === 1) ??
    sources.find((s) => s.language === "bn") ?? {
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

  const primaryEn = sources.find((s) => s.language === "en" && s.is_default === 1) ??
    sources.find((s) => s.language === "en") ?? {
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
           WHERE at.surah_number = ? AND ts.is_active = 1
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

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 12000): Promise<T> {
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
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Admin maintenance helper: Fetches an entire Surah from api.quran.com/api/v4
 * and persists its Ayahs, multiple Bengali/English translations, and Word-by-Word
 * records into Cloudflare D1 in safe D1 batches.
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
  while (page <= 10) {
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

  // Upsert ayahs in batches of 40 statements
  const ayahStmts: D1PreparedStatement[] = [];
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

    if (options.overwrite) {
      ayahStmts.push(
        db
          .prepare(
            `INSERT INTO ayahs (surah_number, ayah_number, verse_key, juz_number, page_number, arabic_text, transliteration, transliteration_bn, translation_bn, translation_en)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(verse_key) DO UPDATE SET
               juz_number = excluded.juz_number,
               page_number = excluded.page_number,
               arabic_text = excluded.arabic_text,
               transliteration = excluded.transliteration,
               transliteration_bn = excluded.transliteration_bn,
               translation_bn = excluded.translation_bn,
               translation_en = excluded.translation_en,
               updated_at = datetime('now')`
          )
          .bind(
            surahNumber,
            v.verse_number,
            v.verse_key,
            v.juz_number ?? 1,
            v.page_number ?? 1,
            v.text_uthmani,
            translit,
            translitBn,
            bnTrans,
            enTrans
          )
      );
    } else {
      ayahStmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO ayahs (surah_number, ayah_number, verse_key, juz_number, page_number, arabic_text, transliteration, transliteration_bn, translation_bn, translation_en)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            surahNumber,
            v.verse_number,
            v.verse_key,
            v.juz_number ?? 1,
            v.page_number ?? 1,
            v.text_uthmani,
            translit,
            translitBn,
            bnTrans,
            enTrans
          )
      );
    }
  }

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

  const transStmts: D1PreparedStatement[] = [];
  const wordStmts: D1PreparedStatement[] = [];
  for (const v of bnVerses) {
    const ayahId = ayahIdByVerseKey.get(v.verse_key);
    if (!ayahId) continue;

    for (const tr of v.translations ?? []) {
      const src = sourceByResourceId.get(tr.resource_id);
      if (!src) continue;
      const cleanText = stripHtmlFootnotes(tr.text ?? "");
      if (!cleanText) continue;

      transStmts.push(
        db
          .prepare(
            options.overwrite
              ? `INSERT INTO ayah_translations (ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text)
                 VALUES (?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(ayah_id, source_slug) DO UPDATE SET
                   translation_text = excluded.translation_text,
                   updated_at = datetime('now')`
              : `INSERT OR IGNORE INTO ayah_translations (ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            ayahId,
            surahNumber,
            v.verse_number,
            v.verse_key,
            src.slug,
            src.language,
            cleanText
          )
      );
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
      const wAudio = w.audio_url ? `https://audio.qurancdn.com/${w.audio_url}` : "";

      if (options.overwrite) {
        wordStmts.push(
          db
            .prepare(
              `INSERT INTO ayah_words (ayah_id, surah_number, ayah_number, word_position, arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(ayah_id, word_position) DO UPDATE SET
                 arabic_word = excluded.arabic_word,
                 transliteration = excluded.transliteration,
                 transliteration_bn = excluded.transliteration_bn,
                 meaning_bn = excluded.meaning_bn,
                 meaning_en = excluded.meaning_en,
                 audio_url = excluded.audio_url,
                 updated_at = datetime('now')`
            )
            .bind(
              ayahId,
              surahNumber,
              v.verse_number,
              pos,
              w.text_uthmani ?? w.text ?? "",
              wTranslit,
              wTranslitBn,
              wMeaningBn,
              wMeaningEn,
              wAudio
            )
        );
      } else {
        wordStmts.push(
          db
            .prepare(
              `INSERT OR IGNORE INTO ayah_words (ayah_id, surah_number, ayah_number, word_position, arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              ayahId,
              surahNumber,
              v.verse_number,
              pos,
              w.text_uthmani ?? w.text ?? "",
              wTranslit,
              wTranslitBn,
              wMeaningBn,
              wMeaningEn,
              wAudio
            )
        );
      }
    }
  }

  for (let i = 0; i < transStmts.length; i += 60) {
    await db.batch(transStmts.slice(i, i + 60));
  }

  for (let i = 0; i < wordStmts.length; i += 60) {
    await db.batch(wordStmts.slice(i, i + 60));
  }

  return {
    importedAyahs: bnVerses.length,
    importedWords: wordStmts.length,
    importedTranslations: transStmts.length,
  };
}
