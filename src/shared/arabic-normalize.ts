const ARABIC_DIACRITICS_REGEX =
  /[\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u06FD\u06FE\u200C-\u200F]/g;

const ARABIC_COMBINING_EXCEPT_DAGGER_ALEF_REGEX =
  /[\u0610-\u061A\u0640\u064B-\u065F\u06D6-\u06ED\u06FD\u06FE\u200C-\u200F]/g;

/**
 * Returns true if `text` contains any Unicode Arabic-block character.
 */
export function containsArabicScript(text: string): boolean {
  return /[\u0600-\u06FF]/.test(String(text || ""));
}

/**
 * Strips Arabic tashkeel/harakat, tatweel, superscript alef, Quranic pause marks, and RTL marks,
 * and normalizes alef variants (ٱ/إ/أ/آ -> ا), alef maksura (ى -> ي), and taa marbuta (ة -> ه),
 * while preserving whitespace for phrase search and FTS indexing.
 */
export function normalizeArabicPhrase(text: string): string {
  return String(text || "")
    .replace(ARABIC_DIACRITICS_REGEX, "")
    .replace(/[ٱإأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Produces an Imla'i-friendly orthographic normalization alongside Uthmani normalization:
 * maps superscript dagger-alef (e.g. مَـٰلِكِ -> مالك, ٱلصَّـٰلِحَـٰتِ -> الصالحات, سَمَـٰوَٰت -> سماوات,
 * ٱلصَّلَوٰةَ -> الصلاه, عَلَىٰ -> علي) and leading hamza-alef (ءا -> ا, e.g. ءَامَنُوا۟ -> امنوا)
 * so standard Arabic keyboard spelling matches Uthmani text seamlessly.
 */
export function normalizeArabicImlaiPhrase(text: string): string {
  return String(text || "")
    .replace(ARABIC_COMBINING_EXCEPT_DAGGER_ALEF_REGEX, "")
    .replace(/ى\u0670/g, "ى")
    .replace(/و\u0670ة/g, "اة")
    .replace(/و\u0670ا(?=\s|$)/g, "ا")
    .replace(/\u0670/g, "ا")
    .replace(/[ٱإأآ]/g, "ا")
    .replace(/ءا/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Builds space-joined normalized Arabic variants for FTS5 indexing when text contains Arabic.
 */
export function buildArabicSearchIndexForms(text: string): string {
  if (!containsArabicScript(text)) return "";
  const std = normalizeArabicPhrase(text);
  if (!std) return "";
  const imlai = normalizeArabicImlaiPhrase(text);
  if (imlai && imlai !== std) {
    return `${std} ${imlai}`;
  }
  return std;
}

/**
 * Checks whether `haystack` matches `query` either via case-insensitive substring
 * or via normalized Arabic (supporting both Uthmani and standard keyboard spellings).
 */
export function matchesTextOrNormalizedArabic(haystack: string, query: string): boolean {
  const hay = String(haystack || "");
  const q = String(query || "").trim();
  if (!q) return true;
  if (hay.toLowerCase().includes(q.toLowerCase())) return true;
  if (!containsArabicScript(q)) return false;

  const qStd = normalizeArabicPhrase(q);
  const qImlai = normalizeArabicImlaiPhrase(q);
  const hayStd = normalizeArabicPhrase(hay);
  const hayImlai = normalizeArabicImlaiPhrase(hay);

  if (qStd && (hayStd.includes(qStd) || hayImlai.includes(qStd))) return true;
  if (qImlai && (hayStd.includes(qImlai) || hayImlai.includes(qImlai))) return true;
  return false;
}

export interface SurahSearchTarget {
  surah_number: number;
  name_simple: string;
  name_english: string;
  name_bengali: string;
  name_arabic: string;
}

/**
 * Matches a Surah across number, English/transliterated/Bengali names,
 * and normalized Arabic name (ignoring diacritics and hamza/alef variations).
 */
import { foldLatinSearchDiacritics, normalizeBengaliAndUnicodeSearch } from "./quran-search";
import { bengaliDigitsToAscii } from "./transliteration";

export function matchesSurahSearch(s: SurahSearchTarget, rawQuery: string): boolean {
  const trimmed = normalizeBengaliAndUnicodeSearch(String(rawQuery || ""));
  const qLower = trimmed.toLowerCase();
  if (!qLower) return true;

  const asciiDigits = bengaliDigitsToAscii(trimmed).replace(/^(?:surah|sura|সূরা|সুরা|সুরাহ)\s*/i, "").trim();
  const num = Number.parseInt(asciiDigits, 10);
  if (Number.isFinite(num) && String(num) === asciiDigits && s.surah_number === num) {
    return true;
  }

  const foldedQuery = foldLatinSearchDiacritics(qLower).toLowerCase();
  const nameSimpleFolded = foldLatinSearchDiacritics(s.name_simple).toLowerCase();
  const nameEnglishFolded = foldLatinSearchDiacritics(s.name_english).toLowerCase();
  const nameBengaliNfc = normalizeBengaliAndUnicodeSearch(s.name_bengali).toLowerCase();

  return (
    s.name_simple.toLowerCase().includes(qLower) ||
    nameSimpleFolded.includes(foldedQuery) ||
    s.name_english.toLowerCase().includes(qLower) ||
    nameEnglishFolded.includes(foldedQuery) ||
    nameBengaliNfc.includes(qLower) ||
    matchesTextOrNormalizedArabic(s.name_arabic, trimmed)
  );
}

/**
 * Normalizes Arabic text for compact word, lemma & root concordance lookups.
 */
export function cleanArabicForConcordance(text: string): string {
  return normalizeArabicPhrase(text)
    .replace(/[\s\-.,/]/g, "")
    .trim();
}
