import {
  DEFAULT_RECITER_ID,
  QURAN_RECITERS,
  type QuranReciterOption,
} from "../../shared/reciters";

export { DEFAULT_RECITER_ID, QURAN_RECITERS, type QuranReciterOption };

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

const TIMINGS_CACHE = new Map<string, Map<number, AyahAudioTiming>>();
const IN_FLIGHT_TIMINGS = new Map<string, Promise<Map<number, AyahAudioTiming>>>();
const IN_FLIGHT_AUDIO_CACHE = new Map<string, Promise<boolean>>();

export const QURAN_AUDIO_CACHE_NAME = "amilus-quran-audio-v1";
export const QURAN_DATA_CACHE_NAME = "amilus-quran-data-v1";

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

function isOfflineNow(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/**
 * Looks up a valid cached Response in persistent CacheStorage (`amilus-quran-audio-v1`).
 */
export async function getCachedAudioResponse(url: string): Promise<Response | null> {
  if (!url || typeof caches === "undefined") return null;
  try {
    const cache = await caches.open(QURAN_AUDIO_CACHE_NAME);
    const direct = await cache.match(url);
    if (direct && direct.ok && direct.type !== "opaque") {
      return direct;
    }
    const globalMatch = await caches.match(url);
    if (globalMatch && globalMatch.ok && globalMatch.type !== "opaque") {
      return globalMatch;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

/**
 * Persists an MP3 Response into `amilus-quran-audio-v1` (CORS-verified & deduplicated).
 */
export async function cacheAudioUrl(url: string): Promise<boolean> {
  if (!url || typeof caches === "undefined") return false;

  const existing = await getCachedAudioResponse(url);
  if (existing) return true;

  const inflight = IN_FLIGHT_AUDIO_CACHE.get(url);
  if (inflight) return inflight;

  if (isOfflineNow()) return false;

  const promise = (async () => {
    try {
      const resp = await fetch(url, { mode: "cors", credentials: "omit" });
      if (!resp.ok || resp.type === "opaque") return false;
      const cache = await caches.open(QURAN_AUDIO_CACHE_NAME);
      await cache.put(url, resp);
      return true;
    } catch {
      return false;
    } finally {
      IN_FLIGHT_AUDIO_CACHE.delete(url);
    }
  })();

  IN_FLIGHT_AUDIO_CACHE.set(url, promise);
  return promise;
}

/**
 * Caches a single Ayah MP3 across its reciter candidate mirrors into CacheStorage.
 */
export async function cacheAyahAudio(
  surahNumber: number,
  ayahNumber: number,
  reciterId: string = DEFAULT_RECITER_ID
): Promise<boolean> {
  const urls = buildAyahAudioUrls(surahNumber, ayahNumber, reciterId);
  for (const url of urls) {
    if (await cacheAudioUrl(url)) {
      return true;
    }
  }
  return false;
}

/**
 * Removes cached MP3 candidates for a specific Ayah and Reciter from CacheStorage.
 */
export async function removeCachedAyahAudio(
  surahNumber: number,
  ayahNumber: number,
  reciterId: string = DEFAULT_RECITER_ID
): Promise<void> {
  if (typeof caches === "undefined") return;
  const urls = buildAyahAudioUrls(surahNumber, ayahNumber, reciterId);
  try {
    const cache = await caches.open(QURAN_AUDIO_CACHE_NAME);
    await Promise.all(urls.map((u) => cache.delete(u)));
  } catch {
    // Ignore storage errors
  }
}

export interface CachedAyahMatch {
  url: string;
  response: Response;
  reciterId: string;
  isFallbackReciter: boolean;
}

function isUrlForReciter(url: string, reciterId: string): boolean {
  if (url.includes(`/data/${reciterId}/`)) return true;
  if (reciterId === "Alafasy_128kbps" && url.includes("/Alafasy/mp3/")) return true;
  return false;
}

/**
 * Resolves a cached Ayah audio Response for the active reciter, or falls back to
 * any cached reciter if offline / preferred reciter is uncached.
 */
export async function findCachedAyahPlayback(
  surahNumber: number,
  ayahNumber: number,
  reciterId: string = DEFAULT_RECITER_ID,
  allowOtherReciters = true
): Promise<CachedAyahMatch | null> {
  if (typeof caches === "undefined") return null;

  const primaryUrls = buildAyahAudioUrls(surahNumber, ayahNumber, reciterId).filter((u) =>
    isUrlForReciter(u, reciterId)
  );
  for (const url of primaryUrls) {
    const resp = await getCachedAudioResponse(url);
    if (resp) {
      return { url, response: resp, reciterId, isFallbackReciter: false };
    }
  }

  if (!allowOtherReciters) return null;

  for (const alt of QURAN_RECITERS) {
    if (alt.id === reciterId) continue;
    const altUrls = buildAyahAudioUrls(surahNumber, ayahNumber, alt.id).filter((u) =>
      isUrlForReciter(u, alt.id)
    );
    for (const url of altUrls) {
      const resp = await getCachedAudioResponse(url);
      if (resp) {
        return { url, response: resp, reciterId: alt.id, isFallbackReciter: true };
      }
    }
  }

  return null;
}

export interface ParsedCachedAyahAudioUrl {
  reciterId: string;
  surahNumber: number;
  ayahNumber: number;
}

/**
 * Parses a cached Ayah recitation MP3 URL into reciterId, surahNumber, and ayahNumber.
 */
export function parseCachedAyahAudioUrl(rawUrl: string): ParsedCachedAyahAudioUrl | null {
  const everyAyahMatch = /\/data\/([^/]+)\/(\d{3})(\d{3})\.mp3(?:$|\?)/.exec(rawUrl);
  if (everyAyahMatch) {
    const surahNumber = Number.parseInt(everyAyahMatch[2], 10);
    const ayahNumber = Number.parseInt(everyAyahMatch[3], 10);
    if (surahNumber >= 1 && surahNumber <= 114 && ayahNumber > 0) {
      return { reciterId: everyAyahMatch[1], surahNumber, ayahNumber };
    }
  }

  const quranComMatch = /\/Alafasy\/mp3\/(\d{3})(\d{3})\.mp3(?:$|\?)/.exec(rawUrl);
  if (quranComMatch) {
    const surahNumber = Number.parseInt(quranComMatch[1], 10);
    const ayahNumber = Number.parseInt(quranComMatch[2], 10);
    if (surahNumber >= 1 && surahNumber <= 114 && ayahNumber > 0) {
      return { reciterId: "Alafasy_128kbps", surahNumber, ayahNumber };
    }
  }

  return null;
}

/**
 * Computes which Surahs have all Ayahs cached for at least one reciter from cached URLs.
 */
export function resolveOfflineReadySurahsFromUrls(
  urls: Iterable<string>,
  surahAyahCounts: ReadonlyMap<number, number>
): Set<number> {
  const perReciterSurah = new Map<string, Set<number>>();
  for (const url of urls) {
    const parsed = parseCachedAyahAudioUrl(url);
    if (!parsed) continue;
    const key = `${parsed.reciterId}:${parsed.surahNumber}`;
    let set = perReciterSurah.get(key);
    if (!set) {
      set = new Set<number>();
      perReciterSurah.set(key, set);
    }
    set.add(parsed.ayahNumber);
  }

  const ready = new Set<number>();
  for (const [key, cachedAyahs] of perReciterSurah) {
    const surahNum = Number.parseInt(key.split(":")[1] ?? "", 10);
    const expected = surahAyahCounts.get(surahNum) ?? 0;
    if (expected > 0 && cachedAyahs.size >= expected) {
      ready.add(surahNum);
    }
  }
  return ready;
}

/**
 * Lists all Ayah numbers in a Surah that actually have cached audio for `reciterId` in CacheStorage.
 */
export async function listCachedAyahNumbersForSurah(
  surahNumber: number,
  reciterId: string = DEFAULT_RECITER_ID
): Promise<Set<number>> {
  const result = new Set<number>();
  if (typeof caches === "undefined") return result;

  const s = Math.min(114, Math.max(1, Math.trunc(surahNumber)));
  try {
    const cache = await caches.open(QURAN_AUDIO_CACHE_NAME);
    if (typeof cache.keys !== "function") return result;
    const reqs = await cache.keys();
    for (const req of reqs) {
      const parsed = parseCachedAyahAudioUrl(req.url);
      if (parsed && parsed.surahNumber === s && parsed.reciterId === reciterId) {
        result.add(parsed.ayahNumber);
      }
    }
  } catch {
    // Ignore storage errors
  }
  return result;
}

/**
 * Lists Surah numbers (1..114) whose full recitation audio is ready offline in CacheStorage.
 */
export async function listOfflineReadySurahs(
  surahAyahCounts: ReadonlyMap<number, number>
): Promise<Set<number>> {
  if (typeof caches === "undefined" || surahAyahCounts.size === 0) return new Set();
  try {
    const cache = await caches.open(QURAN_AUDIO_CACHE_NAME);
    if (typeof cache.keys !== "function") return new Set();
    const reqs = await cache.keys();
    return resolveOfflineReadySurahsFromUrls(
      reqs.map((r) => r.url),
      surahAyahCounts
    );
  } catch {
    return new Set();
  }
}

/**
 * Caches essential static Quran data & word timings alongside all Ayah MP3s for offline playback.
 */
export async function cacheSurahOfflineBundle({
  surahNumber,
  ayahNumbers,
  reciterId,
  hasHeadChunk,
  wordUrls = [],
  onProgress,
  concurrency = 4,
}: {
  surahNumber: number;
  ayahNumbers: number[];
  reciterId: string;
  hasHeadChunk: boolean;
  wordUrls?: string[];
  onProgress?: (completed: number, total: number) => void;
  concurrency?: number;
}): Promise<{ cachedAyahs: number; totalAyahs: number; offlineUrlsReady: boolean }> {
  const s = Math.min(114, Math.max(1, Math.trunc(surahNumber)));
  let dataCached = false;

  if (typeof caches !== "undefined") {
    try {
      const dataCache = await caches.open(QURAN_DATA_CACHE_NAME);
      const dataPaths = [
        "/data/surahs/index.json",
        "/data/translations.json",
        `/data/surahs/${s}.json`,
        `/data/tafsirs/${s}.json`,
        ...(hasHeadChunk ? [`/data/surahs/${s}.head.json`] : []),
      ];
      await Promise.allSettled(
        dataPaths.map(async (p) => {
          const hit = await dataCache.match(p);
          if (hit && hit.ok) {
            dataCached = true;
            return;
          }
          if (isOfflineNow()) return;
          const resp = await fetch(p, { credentials: "same-origin" });
          if (resp.ok) {
            await dataCache.put(p, resp);
            dataCached = true;
          }
        })
      );
      const shellCache = await caches.open("amilus-shell-v1");
      if (!(await shellCache.match("/")) && !isOfflineNow()) {
        const shellResp = await fetch("/", { credentials: "same-origin" });
        if (shellResp.ok) await shellCache.put("/", shellResp);
      }
    } catch {
      // Best-effort data warming
    }
  }

  void loadSurahAudioTimings(s, reciterId);

  const total = ayahNumbers.length;
  let completed = 0;
  let cachedAyahs = 0;
  let cursor = 0;
  const workerCount = Math.max(1, Math.min(concurrency, Math.max(1, total)));

  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < ayahNumbers.length) {
      const idx = cursor++;
      const ayahNum = ayahNumbers[idx];
      const ok = await cacheAyahAudio(s, ayahNum, reciterId);
      if (ok) cachedAyahs += 1;
      completed += 1;
      onProgress?.(completed, total);
    }
  });

  await Promise.all(workers);

  if (wordUrls.length > 0 && !isOfflineNow()) {
    // Warm up sample/short-surah word pronunciation clips in background without delaying completion
    void (async () => {
      const subset = wordUrls.slice(0, 60);
      for (let i = 0; i < subset.length; i += 4) {
        await Promise.allSettled(subset.slice(i, i + 4).map((u) => cacheAudioUrl(u)));
      }
    })();
  }

  return { cachedAyahs, totalAyahs: total, offlineUrlsReady: dataCached };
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
      let arrayBuffer: ArrayBuffer | null = null;
      const cachedResp = await getCachedAudioResponse(url);
      if (cachedResp) {
        arrayBuffer = await cachedResp.arrayBuffer();
      } else if (!isOfflineNow()) {
        const res = await fetch(url, { mode: "cors", credentials: "omit" });
        if (!res.ok) return null;
        if (typeof caches !== "undefined" && res.type !== "opaque") {
          const cloneForCache = res.clone();
          void caches
            .open(QURAN_AUDIO_CACHE_NAME)
            .then((cache) => cache.put(url, cloneForCache))
            .catch(() => {});
        }
        arrayBuffer = await res.arrayBuffer();
      }
      if (!arrayBuffer) return null;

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

    // Fallback to plain HTMLAudioElement (preferring Blob from CacheStorage offline)
    if (token !== wordPlaybackToken) return false;
    let fallbackObjUrl: string | null = null;
    try {
      const cachedResp = await getCachedAudioResponse(url);
      if (token !== wordPlaybackToken) return false;
      const playSrc = cachedResp
        ? (fallbackObjUrl = URL.createObjectURL(await cachedResp.blob()))
        : url;
      if (!cachedResp && isOfflineNow()) {
        continue;
      }
      const audio = new Audio(playSrc);
      activeFallbackWordAudio = audio;
      const cleanupBlob = () => {
        if (fallbackObjUrl) {
          URL.revokeObjectURL(fallbackObjUrl);
          fallbackObjUrl = null;
        }
      };
      audio.onended = () => {
        cleanupBlob();
        if (activeFallbackWordAudio === audio) activeFallbackWordAudio = null;
        if (token === wordPlaybackToken) onEnded?.();
      };
      audio.onerror = () => {
        cleanupBlob();
        if (activeFallbackWordAudio === audio) activeFallbackWordAudio = null;
        if (token === wordPlaybackToken) onEnded?.();
      };
      await audio.play();
      return true;
    } catch {
      if (fallbackObjUrl) {
        URL.revokeObjectURL(fallbackObjUrl);
        fallbackObjUrl = null;
      }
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
    const timingsUrl = `https://api.qurancdn.com/api/qdc/audio/reciters/${reciter.qdcReciterId}/audio_files?chapter=${s}&segments=true`;
    try {
      if (typeof caches !== "undefined") {
        const dataCache = await caches.open(QURAN_DATA_CACHE_NAME);
        const cachedResp = await dataCache.match(timingsUrl);
        if (cachedResp && cachedResp.ok) {
          const cachedJson = (await cachedResp.json()) as {
            audio_files?: Array<{ verse_timings?: unknown }>;
          };
          const parsedCached = parseQdcVerseTimings(cachedJson.audio_files?.[0]?.verse_timings);
          if (parsedCached.size > 0) {
            TIMINGS_CACHE.set(cacheKey, parsedCached);
            return parsedCached;
          }
        }
      }

      if (isOfflineNow()) return new Map<number, AyahAudioTiming>();

      const res = await fetch(timingsUrl);
      if (!res.ok) return new Map<number, AyahAudioTiming>();
      if (typeof caches !== "undefined" && res.type !== "opaque") {
        const clone = res.clone();
        void caches
          .open(QURAN_DATA_CACHE_NAME)
          .then((cache) => cache.put(timingsUrl, clone))
          .catch(() => {});
      }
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
