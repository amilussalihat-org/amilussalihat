import { latinToBengaliPronunciation, stripHtmlFootnotes } from "../../shared/transliteration";
import type { Ayah, AyahWord, Surah } from "../../shared/types";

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

export async function loadSurahWithAyahs(
  db: D1Database,
  surahNumber: number
): Promise<{ surah: Surah | null; ayahs: Ayah[] }> {
  const surah = await db
    .prepare("SELECT * FROM surahs WHERE surah_number = ?")
    .bind(surahNumber)
    .first<Surah>();

  if (!surah) {
    return { surah: null, ayahs: [] };
  }

  const [{ results: ayahRows }, { results: wordRows }] = await Promise.all([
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
  ]);

  const wordsByAyahNumber = new Map<number, AyahWord[]>();
  for (const w of wordRows) {
    const list = wordsByAyahNumber.get(w.ayah_number);
    if (list) {
      list.push(w);
    } else {
      wordsByAyahNumber.set(w.ayah_number, [w]);
    }
  }

  const ayahs = ayahRows.map((a) => ({
    ...a,
    words: wordsByAyahNumber.get(a.ayah_number) ?? [],
  }));

  return { surah, ayahs };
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
 * Fetches an entire Surah from api.quran.com/api/v4 and persists its Ayahs and
 * Word-by-Word records into Cloudflare D1 in safe D1 batches.
 */
export async function hydrateSurahIntoDb(
  db: D1Database,
  surahNumber: number,
  options: { overwrite?: boolean } = {}
): Promise<{ importedAyahs: number; importedWords: number }> {
  const bnVerses: ApiVerse[] = [];
  const enVersesMap = new Map<string, ApiVerse>();

  let page = 1;
  while (page <= 10) {
    const [bnData, enData] = await Promise.all([
      fetchJsonWithTimeout<ApiChapterResponse>(
        `https://api.quran.com/api/v4/verses/by_chapter/${surahNumber}?words=true&language=bn&translations=161,20&per_page=50&page=${page}&fields=text_uthmani,verse_key,verse_number,page_number,juz_number&word_fields=text_uthmani,transliteration,translation`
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
    return { importedAyahs: 0, importedWords: 0 };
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

  const wordStmts: D1PreparedStatement[] = [];
  for (const v of bnVerses) {
    const ayahId = ayahIdByVerseKey.get(v.verse_key);
    if (!ayahId) continue;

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

  for (let i = 0; i < wordStmts.length; i += 60) {
    await db.batch(wordStmts.slice(i, i + 60));
  }

  return { importedAyahs: bnVerses.length, importedWords: wordStmts.length };
}
