import { bengaliDigitsToAscii } from "./transliteration";

/**
 * Only these two editorial translation sources may ever be edited via Admin UI
 * or Admin API endpoints. All classic Bengali and English reference translations
 * (taisirul, mujibur, rawai, zakaria, saheeh, haleem, usmani, yusufali) are locked.
 */
export const EDITORIAL_TRANSLATION_SLUGS = ["amilus_bn", "amilus_en"] as const;
export type EditorialTranslationSlug = (typeof EDITORIAL_TRANSLATION_SLUGS)[number];

const EDITORIAL_SLUG_SET = new Set<string>(EDITORIAL_TRANSLATION_SLUGS);

export function normalizeTranslationSlug(slug: string | null | undefined): string {
  return String(slug ?? "").trim().toLowerCase();
}

export function isEditorialTranslationSlug(
  slug: string | null | undefined
): slug is EditorialTranslationSlug {
  return EDITORIAL_SLUG_SET.has(normalizeTranslationSlug(slug));
}

export interface ParsedVerseKeyQuery {
  surahNumber: number;
  ayahNumber: number;
  verseKey: string;
}

/**
 * Parse direct verse references from Latin, Bengali, or Arabic-Indic numerals,
 * supporting ":", "/", "-", Bengali visarga "ঃ", ".", or "surah X ayah Y".
 */
export function parseQuranVerseKeyQuery(raw: string): ParsedVerseKeyQuery | null {
  const ascii = bengaliDigitsToAscii(String(raw ?? ""))
    .normalize("NFC")
    .trim();
  if (!ascii) return null;

  // Pattern 1: explicit separator like 2:255, ২/২৫৫, 2-255, ২ঃ২৫৫, 2 : 255
  const sepMatch = ascii.match(/(\d{1,3})\s*[:/\-ঃ.]\s*(\d{1,3})/);
  if (sepMatch) {
    const surahNumber = Number.parseInt(sepMatch[1], 10);
    const ayahNumber = Number.parseInt(sepMatch[2], 10);
    if (
      Number.isInteger(surahNumber) &&
      surahNumber >= 1 &&
      surahNumber <= 114 &&
      Number.isInteger(ayahNumber) &&
      ayahNumber >= 1 &&
      ayahNumber <= 286
    ) {
      return {
        surahNumber,
        ayahNumber,
        verseKey: `${surahNumber}:${ayahNumber}`,
      };
    }
  }

  // Pattern 2: "surah 2 ayah 255" / "সূরা ২ আয়াত ২৫৫"
  const labelledMatch = ascii.match(
    /(?:surah|sura|সূরা|সুরা|সুরাহ)\s*(\d{1,3})\s*(?:ayah|ayat|verse|আয়াত|আয়াত|নং)?\s*(\d{1,3})\b/i
  );
  if (labelledMatch) {
    const surahNumber = Number.parseInt(labelledMatch[1], 10);
    const ayahNumber = Number.parseInt(labelledMatch[2], 10);
    if (
      Number.isInteger(surahNumber) &&
      surahNumber >= 1 &&
      surahNumber <= 114 &&
      Number.isInteger(ayahNumber) &&
      ayahNumber >= 1 &&
      ayahNumber <= 286
    ) {
      return {
        surahNumber,
        ayahNumber,
        verseKey: `${surahNumber}:${ayahNumber}`,
      };
    }
  }

  return null;
}

export function parseSurahNumberQuery(raw: string): number | null {
  const ascii = bengaliDigitsToAscii(String(raw ?? ""))
    .normalize("NFC")
    .trim();
  const match = ascii.match(/^(?:surah|sura|সূরা|সুরা|সুরাহ)?\s*(\d{1,3})$/i);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return Number.isInteger(num) && num >= 1 && num <= 114 ? num : null;
}

/**
 * Strip zero-width marks, normalize Unicode to NFC (so Bengali য+় -> য়,
 * ড+় -> ড়, ঢ+় -> ঢ়, ে+া -> ো, ে+ৗ -> ৌ), and normalize whitespace.
 */
export function normalizeBengaliAndUnicodeSearch(text: string): string {
  return String(text ?? "")
    .replace(/[\u200B-\u200F\uFEFF]/g, "")
    .normalize("NFC")
    .replace(/[’‘ʻ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fold Latin academic diacritics (e.g. "Allāh" -> "Allah", "raḥmān" -> "rahman")
 * while leaving Bengali and Arabic scripts completely intact.
 */
export function foldLatinSearchDiacritics(text: string): string {
  const base = normalizeBengaliAndUnicodeSearch(text);
  // NFD-decompose Latin characters and remove only combining diacritical marks
  // in U+0300..U+036F plus Quranic hamza/ayn transliteration symbols.
  const folded = base
    .replace(/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]+/g, (word) =>
      word
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .normalize("NFC")
    )
    .replace(/[ʿʾ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return folded;
}

/**
 * Expand a single search token to cover both precomposed Bengali NFC (য়/ড়/ঢ়)
 * and decomposed NFD (য+় / ড+় / ঢ+়) plus folded Latin diacritics.
 */
export function expandSearchTokenVariants(token: string): string[] {
  const nfc = normalizeBengaliAndUnicodeSearch(token);
  if (!nfc) return [];

  const variants = new Set<string>([nfc]);
  const latinFolded = foldLatinSearchDiacritics(nfc);
  if (latinFolded) variants.add(latinFolded);

  const nuktaDecomposed = nfc
    .replace(/য়/g, "য\u09BC")
    .replace(/ড়/g, "ড\u09BC")
    .replace(/ঢ়/g, "ঢ\u09BC");
  if (nuktaDecomposed !== nfc) {
    variants.add(nuktaDecomposed);
  }

  return Array.from(variants);
}

/**
 * Tokenize a non-Arabic Ayah search query into clean search terms (up to 8).
 */
export function tokenizeNonArabicAyahQuery(rawQuery: string): string[] {
  const normalized = normalizeBengaliAndUnicodeSearch(rawQuery)
    .replace(/[.,?!;:"'()[\]{}।—–…<>]/g, " ")
    .trim();
  if (!normalized) return [];
  const rawTokens = normalized.split(/\s+/).filter(Boolean);
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const token of rawTokens) {
    const clean = token.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(clean);
    if (deduped.length >= 8) break;
  }
  return deduped;
}
