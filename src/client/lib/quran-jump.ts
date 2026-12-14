import type { Surah } from "../../shared/types";
import { matchesSurahSearch } from "../../shared/arabic-normalize";
import { toAsciiDigits } from "./auto-translate";

export type QuranJumpResolution =
  | { kind: "ayah"; surahNumber: number; ayahNumber: number }
  | { kind: "surah"; surahNumber: number; matchedSurah?: Surah };

function normalizeBanglaLoose(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\u0981\u09BC]/g, "")
    .replace(/^সূরা\s+|^সুরা\s+/i, "")
    .replace(/^আল[-\s]+|^আর[-\s]+|^আস[-\s]+|^আন[-\s]+|^আত[-\s]+|^আদ[-\s]+/i, "")
    .replace(/[-–—_\s]+/g, "");
}

/**
 * Parses quick Quran jump expressions such as "2/255", "২ঃ২৫৫", "2:255", "2-255",
 * standalone Ayah number "২৫৫", Surah number "2", or Surah name ("বাকারা", "Baqarah", "الفاتحة").
 */
export function parseQuranJumpQuery(
  rawQuery: string,
  allSurahs: Surah[],
  currentSurahNum: number,
  currentSurahAyahCount: number
): QuranJumpResolution | null {
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;

  const ascii = toAsciiDigits(trimmed).trim();

  // Match S:A, S/A, S-A, SঃA (Bengali visarga U+0983)
  const pairMatch = ascii.match(/^(\d{1,3})\s*[:/\-ঃ\u0983]\s*(\d{1,3})$/);
  if (pairMatch) {
    const s = Number.parseInt(pairMatch[1], 10);
    const a = Number.parseInt(pairMatch[2], 10);
    if (s >= 1 && s <= 114 && a >= 1) {
      const targetMeta = allSurahs.find((item) => item.surah_number === s);
      const maxA = targetMeta?.ayah_count ?? 286;
      return {
        kind: "ayah",
        surahNumber: s,
        ayahNumber: Math.min(Math.max(1, a), maxA),
      };
    }
  }

  // Match plain digits: either Ayah in current Surah (if <= ayahCount) or Surah number (1..114)
  if (/^\d{1,3}$/.test(ascii)) {
    const num = Number.parseInt(ascii, 10);
    if (num >= 1 && currentSurahAyahCount > 0 && num <= currentSurahAyahCount) {
      return { kind: "ayah", surahNumber: currentSurahNum, ayahNumber: num };
    }
    if (num >= 1 && num <= 114) {
      return {
        kind: "surah",
        surahNumber: num,
        matchedSurah: allSurahs.find((s) => s.surah_number === num),
      };
    }
    if (num > currentSurahAyahCount && currentSurahAyahCount > 0) {
      return {
        kind: "ayah",
        surahNumber: currentSurahNum,
        ayahNumber: currentSurahAyahCount,
      };
    }
  }

  // Match Surah name across Arabic, Bengali, English, or loose transliterated prefix
  const directMatch = allSurahs.find((s) => matchesSurahSearch(s, trimmed));
  if (directMatch) {
    return {
      kind: "surah",
      surahNumber: directMatch.surah_number,
      matchedSurah: directMatch,
    };
  }

  const looseQuery = normalizeBanglaLoose(ascii);
  if (looseQuery.length >= 2) {
    const looseMatch = allSurahs.find((s) => {
      const candidates = [s.name_bengali, s.name_simple, s.name_english];
      return candidates.some((c) => normalizeBanglaLoose(c).includes(looseQuery));
    });
    if (looseMatch) {
      return {
        kind: "surah",
        surahNumber: looseMatch.surah_number,
        matchedSurah: looseMatch,
      };
    }
  }

  return null;
}
