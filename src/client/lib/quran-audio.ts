export interface QuranReciterOption {
  id: string;
  qdcReciterId: number;
  nameBn: string;
  nameEn: string;
}

export interface WordTimingSegment {
  pos: number;
  start: number;
  end: number;
}

export interface AyahAudioTiming {
  ayah: number;
  spanMs: number;
  words: WordTimingSegment[];
}

export const QURAN_RECITERS: readonly QuranReciterOption[] = [
  {
    id: "Alafasy_128kbps",
    qdcReciterId: 7,
    nameBn: "মিশারী রাশিদ আল-আফাসী",
    nameEn: "Mishary Rashid Alafasy",
  },
  {
    id: "Husary_128kbps",
    qdcReciterId: 6,
    nameBn: "মাহমুদ খলিল আল-হুসারী",
    nameEn: "Mahmoud Khalil Al-Husary",
  },
  {
    id: "Abdul_Basit_Murattal_192kbps",
    qdcReciterId: 2,
    nameBn: "আবদুল বাসিত (মুরাত্তাল)",
    nameEn: "Abdul Basit (Murattal)",
  },
] as const;

export const DEFAULT_RECITER_ID = "Alafasy_128kbps";

const TIMINGS_CACHE = new Map<string, Map<number, AyahAudioTiming>>();
const IN_FLIGHT_TIMINGS = new Map<string, Promise<Map<number, AyahAudioTiming>>>();

const STANDALONE_WAQF_MARK_RE = /^[\u06D6-\u06ED\u06DE\u06E9]+$/;

/**
 * Builds deterministic primary and fallback Ayah recitation MP3 URLs
 * without requiring extra D1 reads (zero database cost).
 */
export function buildAyahAudioUrls(
  surahNumber: number,
  ayahNumber: number,
  reciterId: string = DEFAULT_RECITER_ID
): string[] {
  const s = Math.min(114, Math.max(1, Math.trunc(surahNumber)));
  const a = Math.max(1, Math.trunc(ayahNumber));
  const sStr = String(s).padStart(3, "0");
  const aStr = String(a).padStart(3, "0");
  const validReciter = QURAN_RECITERS.some((r) => r.id === reciterId)
    ? reciterId
    : DEFAULT_RECITER_ID;

  const primary = `https://everyayah.com/data/${validReciter}/${sStr}${aStr}.mp3`;
  const secondary =
    validReciter === "Alafasy_128kbps"
      ? `https://verses.quran.com/Alafasy/mp3/${sStr}${aStr}.mp3`
      : `https://everyayah.com/data/Alafasy_128kbps/${sStr}${aStr}.mp3`;

  return [primary, secondary];
}

/**
 * Parses QDC verse_timings segments JSON into a Surah -> Ayah relative-millisecond lookup map.
 */
export function parseQdcVerseTimings(verseTimings: unknown): Map<number, AyahAudioTiming> {
  const map = new Map<number, AyahAudioTiming>();
  if (!Array.isArray(verseTimings)) return map;

  for (const item of verseTimings) {
    if (!item || typeof item !== "object") continue;
    const rec = item as {
      verse_key?: unknown;
      timestamp_from?: unknown;
      timestamp_to?: unknown;
      segments?: unknown;
    };
    const keyParts = String(rec.verse_key ?? "").split(":");
    const ayahNum = Number.parseInt(keyParts[1] ?? "", 10);
    if (!Number.isInteger(ayahNum) || ayahNum <= 0) continue;

    const baseStart = typeof rec.timestamp_from === "number" ? rec.timestamp_from : 0;
    const endMs = typeof rec.timestamp_to === "number" ? rec.timestamp_to : baseStart;
    const spanMs = Math.max(0, endMs - baseStart);

    const words: WordTimingSegment[] = [];
    if (Array.isArray(rec.segments)) {
      for (const seg of rec.segments) {
        if (!Array.isArray(seg) || seg.length < 3) continue;
        const pos = Number(seg[0]);
        const sMs = Number(seg[1]);
        const eMs = Number(seg[2]);
        if (!Number.isInteger(pos) || pos <= 0 || !Number.isFinite(sMs) || !Number.isFinite(eMs)) {
          continue;
        }
        const relStart = Math.max(0, sMs - baseStart);
        const relEnd = Math.max(relStart + 80, eMs - baseStart);
        words.push({ pos, start: relStart, end: relEnd });
      }
    }

    words.sort((a, b) => a.start - b.start || a.pos - b.pos);
    map.set(ayahNum, { ayah: ayahNum, spanMs, words });
  }

  return map;
}

/**
 * Fetches word-by-word recitation segment timestamps for a Surah and Reciter directly
 * from QuranCDN QDC API (CORS-enabled, zero D1 cost, cached in browser RAM).
 */
export async function loadSurahAudioTimings(
  surahNumber: number,
  reciterId: string = DEFAULT_RECITER_ID
): Promise<Map<number, AyahAudioTiming>> {
  const s = Math.min(114, Math.max(1, Math.trunc(surahNumber)));
  const reciter =
    QURAN_RECITERS.find((r) => r.id === reciterId) ?? QURAN_RECITERS[0];
  const cacheKey = `${s}:${reciter.qdcReciterId}`;

  const cached = TIMINGS_CACHE.get(cacheKey);
  if (cached) return cached;

  const existingPromise = IN_FLIGHT_TIMINGS.get(cacheKey);
  if (existingPromise) return existingPromise;

  const promise = (async () => {
    try {
      const res = await fetch(
        `https://api.qurancdn.com/api/qdc/audio/reciters/${reciter.qdcReciterId}/audio_files?chapter=${s}&segments=true`
      );
      if (!res.ok) return new Map<number, AyahAudioTiming>();
      const data = (await res.json()) as {
        audio_files?: Array<{ verse_timings?: unknown }>;
      };
      const parsed = parseQdcVerseTimings(data.audio_files?.[0]?.verse_timings);
      if (parsed.size > 0) {
        TIMINGS_CACHE.set(cacheKey, parsed);
      }
      return parsed;
    } catch {
      return new Map<number, AyahAudioTiming>();
    } finally {
      IN_FLIGHT_TIMINGS.delete(cacheKey);
    }
  })();

  IN_FLIGHT_TIMINGS.set(cacheKey, promise);
  return promise;
}

/**
 * Computes the active 1-based word position for an Ayah at `currentMs`.
 * Uses QDC millisecond segments when available, with smooth duration fallback.
 */
export function findActiveWordPosition(
  timing: AyahAudioTiming | undefined,
  currentMs: number,
  actualDurationMs: number,
  totalWords: number
): number | null {
  if (currentMs < 0) return null;

  if (timing && timing.words.length > 0) {
    let effectiveMs = currentMs;
    if (
      actualDurationMs > 0 &&
      timing.spanMs > 0 &&
      Math.abs(actualDurationMs - timing.spanMs) > Math.max(600, timing.spanMs * 0.15)
    ) {
      effectiveMs = currentMs * (timing.spanMs / actualDurationMs);
    }

    for (let i = 0; i < timing.words.length; i++) {
      const w = timing.words[i];
      const nextW = timing.words[i + 1];
      const start = Math.max(0, w.start - 80);
      const end = nextW ? Math.max(w.end, nextW.start) : w.end + 250;
      if (effectiveMs >= start && effectiveMs < end) {
        return w.pos;
      }
    }

    const last = timing.words[timing.words.length - 1];
    if (last && effectiveMs >= last.start) {
      return last.pos;
    }
  }

  // Fallback linear interpolation if segment timings are unavailable or still loading
  if (totalWords > 0 && actualDurationMs > 0) {
    const ratio = Math.min(0.9999, Math.max(0, currentMs / actualDurationMs));
    return Math.min(totalWords, Math.floor(ratio * totalWords) + 1);
  }

  return null;
}

/**
 * Splits Arabic verse text into tokens aligned with 1-based word positions,
 * keeping standalone Uthmani waqf/stop symbols unnumbered so word highlight matches audio segments.
 */
export function tokenizeArabicTextWithPositions(
  arabicText: string
): Array<{ text: string; wordPos: number | null }> {
  const parts = arabicText.trim().split(/\s+/).filter(Boolean);
  const tokens: Array<{ text: string; wordPos: number | null }> = [];
  let pos = 0;

  for (const part of parts) {
    if (STANDALONE_WAQF_MARK_RE.test(part)) {
      tokens.push({ text: part, wordPos: null });
    } else {
      pos += 1;
      tokens.push({ text: part, wordPos: pos });
    }
  }
  return tokens;
}
