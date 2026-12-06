import type {
  Ayah,
  AyahTranslation,
  AyahWord,
  Surah,
  TranslationSource,
} from "./types";

export interface StaticSurahBundle {
  surah: Surah;
  ayahs: Ayah[];
  translation_sources: TranslationSource[];
  source: string;
  isPartial?: boolean;
  totalAyahs?: number;
}

export const HEAD_CHUNK_AYAH_COUNT = 14;

/** Surahs with <= 16 Ayahs (29 short Surahs) fit comfortably in a single tiny file with no .head.json split. */
export const SHORT_STATIC_SURAH_NUMBERS = new Set<number>([
  1, 60, 61, 62, 63, 65, 66, 91, 93, 94, 95, 97, 98, 99,
  100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114,
]);

export function hasSurahHeadChunk(surahNumber: number): boolean {
  return (
    Number.isInteger(surahNumber) &&
    surahNumber >= 1 &&
    surahNumber <= 114 &&
    !SHORT_STATIC_SURAH_NUMBERS.has(surahNumber)
  );
}

export function hasEffectiveSurahOverlay(
  overlay: SurahOverlayResponse | null | undefined
): boolean {
  if (!overlay) return false;
  return (
    (overlay.custom_translations?.length ?? 0) > 0 ||
    (overlay.edited_ayahs?.length ?? 0) > 0 ||
    Boolean(overlay.edited_words && overlay.edited_words.length > 0)
  );
}

export interface SurahOverlayResponse {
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

export interface StaticAyahPreviewEntry {
  /** Arabic text */
  a: string;
  /** Primary Bengali translation (Taisirul) */
  b: string;
  /** Primary English translation (Saheeh International) */
  e: string;
  /** Custom editorial Bengali translation (Amilus Salihat) if present */
  cb?: string;
  /** Custom editorial English translation (Amilus Salihat) if present */
  ce?: string;
}

export type StaticAyahPreviewMap = Record<string, StaticAyahPreviewEntry>;

export interface PackedTafsirEdition {
  texts: string[];
  map: Record<string, number>;
}

export interface StaticSurahTafsirBundle {
  surah: number;
  bn_ibn_kathir?: PackedTafsirEdition;
  en_ibn_kathir?: PackedTafsirEdition;
  en_jalalayn?: PackedTafsirEdition;
  ar_jalalayn?: PackedTafsirEdition;
}

export function resolvePackedTafsirText(
  edition: PackedTafsirEdition | undefined,
  ayahNumber: number
): string {
  if (!edition) return "";
  const idx = edition.map[String(ayahNumber)];
  if (typeof idx !== "number" || idx < 0 || idx >= edition.texts.length) return "";
  return edition.texts[idx] ?? "";
}

export const PREVIEW_BUCKET_MAX_SURAH = [
  2, 4, 6, 8, 11, 16, 22, 32, 46, 66, 114,
] as const;

export function getPreviewBucketForSurah(surahNumber: number): number {
  for (let i = 0; i < PREVIEW_BUCKET_MAX_SURAH.length; i++) {
    if (surahNumber <= PREVIEW_BUCKET_MAX_SURAH[i]) {
      return i + 1;
    }
  }
  return PREVIEW_BUCKET_MAX_SURAH.length;
}

/**
 * Merges tiny custom D1 edits (Amilus Salihat + Admin edits) on top of static CDN Surah JSON.
 * Used cleanly in both Cloudflare Worker routes and the React browser client.
 */
export function mergeSurahWithOverlay(
  base: StaticSurahBundle,
  overlay: SurahOverlayResponse | null | undefined
): StaticSurahBundle {
  if (!overlay) return base;

  const translationSources =
    overlay.translation_sources?.length > 0
      ? overlay.translation_sources
      : base.translation_sources;
  const sourceBySlug = new Map(translationSources.map((s) => [s.slug, s]));
  const orderIndex = new Map(
    translationSources.map((s, idx) => [`${s.language}:${s.slug}`, idx])
  );

  const customByAyah = new Map<number, typeof overlay.custom_translations>();
  for (const row of overlay.custom_translations ?? []) {
    const arr = customByAyah.get(row.ayah_number) ?? [];
    arr.push(row);
    customByAyah.set(row.ayah_number, arr);
  }

  const editedAyahByNum = new Map(
    (overlay.edited_ayahs ?? []).map((a) => [a.ayah_number, a])
  );
  const wordsByAyah = new Map<number, AyahWord[]>();
  if (overlay.has_full_edits && overlay.edited_words) {
    for (const w of overlay.edited_words) {
      const arr = wordsByAyah.get(w.ayah_number) ?? [];
      arr.push(w);
      wordsByAyah.set(w.ayah_number, arr);
    }
  }

  const mergedAyahs = base.ayahs.map((a) => {
    const edited = editedAyahByNum.get(a.ayah_number);
    const customRows = customByAyah.get(a.ayah_number);
    const editedWords = wordsByAyah.get(a.ayah_number);

    if (!edited && (!customRows || customRows.length === 0) && (!editedWords || editedWords.length === 0)) {
      return a;
    }

    let translations = a.translations ?? [];
    if (customRows && customRows.length > 0) {
      const bySlug = new Map<string, AyahTranslation>(
        translations.map((t) => [t.source_slug, t])
      );
      for (const c of customRows) {
        const meta = sourceBySlug.get(c.source_slug);
        if (!meta) continue;
        if (!c.translation_text.trim()) {
          bySlug.delete(c.source_slug);
        } else {
          bySlug.set(c.source_slug, {
            source_slug: c.source_slug,
            language: c.language,
            name_bn: meta.name_bn,
            name_en: meta.name_en,
            author_bn: meta.author_bn,
            author_en: meta.author_en,
            translation_text: c.translation_text,
          });
        }
      }
      translations = Array.from(bySlug.values()).sort((x, y) => {
        const ix = orderIndex.get(`${x.language}:${x.source_slug}`) ?? 999;
        const iy = orderIndex.get(`${y.language}:${y.source_slug}`) ?? 999;
        return ix - iy;
      });
    }

    return {
      ...a,
      ...(edited ?? {}),
      words: editedWords && editedWords.length > 0 ? editedWords : a.words,
      translations,
    };
  });

  return {
    surah: overlay.surah ?? base.surah,
    ayahs: mergedAyahs,
    translation_sources: translationSources,
    source: "static+overlay",
  };
}
