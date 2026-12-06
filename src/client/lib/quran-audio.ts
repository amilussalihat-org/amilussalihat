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
 * Builds the canonical QuranCDN WBW word pronunciation MP3 URL directly from 1-based word_position.
 * Avoids Quran.com API `w.audio_url` off-by-one/two shifts around inline waqf pause marks (0 D1 reads).
 */
export function buildWordAudioUrl(
  surahNumber: number,
  ayahNumber: number,
  wordPosition: number
): string {
  const s = String(Math.min(114, Math.max(1, Math.trunc(surahNumber)))).padStart(3, "0");
  const a = String(Math.max(1, Math.trunc(ayahNumber))).padStart(3, "0");
  const p = String(Math.max(1, Math.trunc(wordPosition))).padStart(3, "0");
  return `https://audio.qurancdn.com/wbw/${s}_${a}_${p}.mp3`;
}

/**
 * Returns deduplicated candidate URLs for word pronunciation (canonical word_position URL first).
 */
export function buildWordAudioCandidates(
  surahNumber: number,
  ayahNumber: number,
  wordPosition: number,
  storedAudioUrl?: string | null
): string[] {
  const canonical = buildWordAudioUrl(surahNumber, ayahNumber, wordPosition);
  const stored = String(storedAudioUrl || "").trim();
  if (stored && stored !== canonical) {
    return [canonical, stored];
  }
  return [canonical];
}

interface CachedWordAudio {
  buffer: AudioBuffer;
  startSec: number;
  durationSec: number;
}

const MAX_WORD_BUFFER_CACHE = 180;
const WORD_BUFFER_CACHE = new Map<string, CachedWordAudio>();
const IN_FLIGHT_WORD_PREFETCH = new Map<string, Promise<CachedWordAudio | null>>();

let sharedAudioCtx: AudioContext | null = null;
let wordPlaybackToken = 0;
let activeWordSource: AudioBufferSourceNode | null = null;
let activeFallbackWordAudio: HTMLAudioElement | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

/**
 * Detects leading & trailing silence in a decoded WBW clip so playback starts
 * immediately on the spoken consonant without the baked-in ~400ms MP3 pause.
 */
export function computeTrimmedAudioWindow(
  channelData: Float32Array,
  sampleRate: number
): { startSec: number; durationSec: number } {
  const len = channelData.length;
  const totalSec = len / sampleRate;
  if (len === 0 || sampleRate <= 0) {
    return { startSec: 0, durationSec: totalSec };
  }

  const startThreshold = 0.01;
  const endThreshold = 0.008;
  let firstActive = 0;
  for (let i = 0; i < len; i += 8) {
    if (Math.abs(channelData[i]) >= startThreshold) {
      firstActive = i;
      break;
    }
  }

  let lastActive = len - 1;
  for (let i = len - 1; i >= firstActive; i -= 8) {
    if (Math.abs(channelData[i]) >= endThreshold) {
      lastActive = i;
      break;
    }
  }

  const leadInSamples = Math.round(sampleRate * 0.012);
  const tailOutSamples = Math.round(sampleRate * 0.045);
  const startSample = Math.max(0, firstActive - leadInSamples);
  const endSample = Math.min(len, lastActive + tailOutSamples);
  const startSec = startSample / sampleRate;
  const durationSec = Math.max(0.08, (endSample - startSample) / sampleRate);

  return { startSec, durationSec };
}

function setCachedWordAudio(url: string, entry: CachedWordAudio): void {
  if (WORD_BUFFER_CACHE.has(url)) {
    WORD_BUFFER_CACHE.delete(url);
  }
  WORD_BUFFER_CACHE.set(url, entry);
  while (WORD_BUFFER_CACHE.size > MAX_WORD_BUFFER_CACHE) {
    const oldestKey = WORD_BUFFER_CACHE.keys().next().value;
    if (oldestKey === undefined) break;
    WORD_BUFFER_CACHE.delete(oldestKey);
  }
}

async function fetchAndDecodeWordAudio(url: string): Promise<CachedWordAudio | null> {
  const existing = WORD_BUFFER_CACHE.get(url);
  if (existing) return existing;

  const inflight = IN_FLIGHT_WORD_PREFETCH.get(url);
  if (inflight) return inflight;

  const ctx = getAudioContext();
  if (!ctx) return null;

  const promise = (async () => {
    try {
      const res = await fetch(url, { mode: "cors", credentials: "omit" });
      if (!res.ok) return null;
      const arrayBuffer = await res.arrayBuffer();
      const buffer = await ctx.decodeAudioData(arrayBuffer);
      const { startSec, durationSec } = computeTrimmedAudioWindow(
        buffer.getChannelData(0),
        buffer.sampleRate
      );
      const entry: CachedWordAudio = { buffer, startSec, durationSec };
      setCachedWordAudio(url, entry);
      return entry;
    } catch {
      return null;
    } finally {
      IN_FLIGHT_WORD_PREFETCH.delete(url);
    }
  })();

  IN_FLIGHT_WORD_PREFETCH.set(url, promise);
  return promise;
}

export function prefetchWordAudio(url: string): void {
  if (!url || WORD_BUFFER_CACHE.has(url) || IN_FLIGHT_WORD_PREFETCH.has(url)) return;
  void fetchAndDecodeWordAudio(url);
}

export function stopActiveWordAudio(): void {
  wordPlaybackToken += 1;
  if (activeWordSource) {
    activeWordSource.onended = null;
    try {
      activeWordSource.stop();
      activeWordSource.disconnect();
    } catch {
      // Already stopped
    }
    activeWordSource = null;
  }
  if (activeFallbackWordAudio) {
    activeFallbackWordAudio.onended = null;
    activeFallbackWordAudio.onerror = null;
    activeFallbackWordAudio.pause();
    activeFallbackWordAudio.removeAttribute("src");
    activeFallbackWordAudio.load();
    activeFallbackWordAudio = null;
  }
}

/**
 * Plays a single WBW pronunciation immediately from trimmed Web Audio cache (0ms dead silence)
 * with strict monotonic cancellation so rapid word clicks never play stale previous audio.
 */
export async function playWordPronunciation(
  urls: string[],
  onEnded?: () => void
): Promise<boolean> {
  stopActiveWordAudio();
  const token = wordPlaybackToken;
  const ctx = getAudioContext();

  for (const url of urls) {
    if (!url) continue;
    if (token !== wordPlaybackToken) return false;

    if (ctx) {
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      const cached = WORD_BUFFER_CACHE.get(url) ?? (await fetchAndDecodeWordAudio(url));
      if (token !== wordPlaybackToken) return false;
      if (cached) {
        try {
          if (ctx.state === "suspended") {
            await ctx.resume();
          }
          if (token !== wordPlaybackToken) return false;
          const source = ctx.createBufferSource();
          source.buffer = cached.buffer;
          source.connect(ctx.destination);
          source.onended = () => {
            if (activeWordSource === source) {
              activeWordSource = null;
            }
            if (token === wordPlaybackToken) {
              onEnded?.();
            }
          };
          activeWordSource = source;
          source.start(0, cached.startSec, cached.durationSec);
          return true;
        } catch {
          // Fall through to HTMLAudioElement fallback
        }
      }
    }

    // Fallback to plain HTMLAudioElement if Web Audio / CORS decode fails
    if (token !== wordPlaybackToken) return false;
    try {
      const audio = new Audio(url);
      activeFallbackWordAudio = audio;
      audio.onended = () => {
        if (activeFallbackWordAudio === audio) activeFallbackWordAudio = null;
        if (token === wordPlaybackToken) onEnded?.();
      };
      audio.onerror = () => {
        if (activeFallbackWordAudio === audio) activeFallbackWordAudio = null;
        if (token === wordPlaybackToken) onEnded?.();
      };
      await audio.play();
      return true;
    } catch {
      if (activeFallbackWordAudio) {
        activeFallbackWordAudio.pause();
        activeFallbackWordAudio = null;
      }
    }
  }

  if (token === wordPlaybackToken) onEnded?.();
  return false;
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

export interface ViewportRectLike {
  top: number;
  bottom: number;
  height: number;
}

export interface ComputePlaybackScrollParams {
  wordRect: ViewportRectLike;
  scrollY: number;
  viewportHeight: number;
  safeTop: number;
  safeBottom: number;
  maxScrollY?: number;
}

/**
 * Computes the next vertical scrollY to keep the active highlighted WBW word comfortably
 * inside `[safeTop, safeBottom]`, advancing one gentle step upward whenever recitation
 * reaches the lower edge of the viewport on long Ayahs (e.g. 2:25-26) for Mobile & Desktop.
 * Returns null if the element is already comfortably visible.
 */
export function computePlaybackElementScrollTop({
  wordRect,
  scrollY,
  viewportHeight,
  safeTop,
  safeBottom,
  maxScrollY,
}: ComputePlaybackScrollParams): number | null {
  if (viewportHeight <= 0) return null;

  const clampedSafeTop = Math.max(0, Math.min(safeTop, viewportHeight * 0.45));
  const minBand = Math.max(wordRect.height + 24, 96);
  const clampedSafeBottom = Math.max(
    clampedSafeTop + minBand,
    Math.min(safeBottom, viewportHeight - 12)
  );
  const bandHeight = clampedSafeBottom - clampedSafeTop;

  if (wordRect.top >= clampedSafeTop && wordRect.bottom <= clampedSafeBottom) {
    return null;
  }

  let desiredScreenTop: number;
  if (wordRect.bottom > clampedSafeBottom) {
    // Advance one comfortable step upward: keep ~1 previous row context above and reveal upcoming rows below
    const maxLanding = Math.max(8, bandHeight - wordRect.height - 18);
    const stepOffset =
      wordRect.height >= bandHeight - 24
        ? 12
        : Math.min(Math.round(bandHeight * 0.34), 170, maxLanding);
    desiredScreenTop = clampedSafeTop + stepOffset;
  } else {
    // Revealed from behind top sticky bar: land gently below safeTop
    const topMargin = Math.min(28, Math.max(8, Math.round((bandHeight - wordRect.height) * 0.15)));
    desiredScreenTop = Math.min(
      clampedSafeTop + topMargin,
      Math.max(clampedSafeTop, clampedSafeBottom - wordRect.height - 8)
    );
  }

  let targetTop = Math.max(0, Math.round(scrollY + wordRect.top - desiredScreenTop));
  if (typeof maxScrollY === "number" && Number.isFinite(maxScrollY)) {
    targetTop = Math.min(targetTop, Math.max(0, Math.round(maxScrollY)));
  }

  if (Math.abs(targetTop - scrollY) < 8) {
    return null;
  }

  return targetTop;
}
