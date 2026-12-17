import { useSyncExternalStore } from "react";
import {
  HAS_BENGALI_RE,
  TRANSLATE_CHUNK_THRESHOLD,
  splitHtmlIntoBlocks,
  splitTextIntoBlocks,
} from "../../shared/translation-chunks";
import { toAsciiDigits, localizeDigits } from "./digits";

export { toAsciiDigits, localizeDigits };

interface AutoTranslateModule {
  instantTranslateBnToEn: (input: string) => string;
  instantTranslateHtmlToEn: (html: string) => string;
  translateSurahNameBnToEn: (surahNumber: number, nameBn: string) => string;
  isExactBnToEnMatch?: (input: string, format?: "text" | "html") => boolean;
}

const LIVE_CACHE_STORAGE_KEY = "amilus_live_en_tx_v3";
const MAX_CLIENT_TX_ENTRIES = 350;
const MAX_PARTIAL_TX_ENTRIES = 150;
const MAX_PERSIST_ENTRY_CHARS = 32000;
const MAX_PERSIST_TOTAL_CHARS = 450000;
const MAX_RETRY_ATTEMPTS = 2;

let loadedModule: AutoTranslateModule | null = null;
let inFlightModulePromise: Promise<AutoTranslateModule> | null = null;
let translatorVersion = 0;

const listeners = new Set<() => void>();
const liveCache = new Map<string, string>();
const ephemeralPartialCache = new Map<string, string>();
const pendingBatch = new Map<string, { text: string; format: "text" | "html" }>();
const inFlightKeys = new Set<string>();
const failedUntilMap = new Map<string, number>();
const retryCounts = new Map<string, number>();

let batchTimer: ReturnType<typeof setTimeout> | null = null;
let storageHydrated = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function countBengaliChars(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x0980 && code <= 0x09ff) {
      count++;
    }
  }
  return count;
}

function notifyListeners(): void {
  translatorVersion += 1;
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // Ignore subscriber errors
    }
  }
}

function hydrateLiveCacheFromStorage(): void {
  if (storageHydrated || typeof window === "undefined") return;
  storageHydrated = true;
  try {
    const raw = window.localStorage.getItem(LIVE_CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const entry of parsed) {
      if (
        Array.isArray(entry) &&
        typeof entry[0] === "string" &&
        typeof entry[1] === "string" &&
        entry[1].trim() &&
        !HAS_BENGALI_RE.test(entry[1])
      ) {
        liveCache.set(entry[0], entry[1]);
      }
    }
  } catch {
    // Ignore corrupted storage
  }
}

function schedulePersistLiveCache(): void {
  if (typeof window === "undefined") return;
  if (persistTimer) return;
  persistTimer = globalThis.setTimeout(() => {
    persistTimer = null;
    try {
      const entries = Array.from(liveCache.entries()).slice(-MAX_CLIENT_TX_ENTRIES);
      const compact: Array<[string, string]> = [];
      let totalChars = 0;
      for (let i = entries.length - 1; i >= 0; i--) {
        const [k, v] = entries[i];
        if (!v.trim() || HAS_BENGALI_RE.test(v)) continue;
        if (k.length + v.length > MAX_PERSIST_ENTRY_CHARS) continue;
        if (totalChars + k.length + v.length > MAX_PERSIST_TOTAL_CHARS) break;
        compact.push([k, v]);
        totalChars += k.length + v.length;
      }
      compact.reverse();
      window.localStorage.setItem(LIVE_CACHE_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota errors
    }
  }, 250);
}

function setLiveCacheEntry(key: string, value: string): void {
  if (!value.trim() || HAS_BENGALI_RE.test(value)) return;
  ephemeralPartialCache.delete(key);
  retryCounts.delete(key);
  failedUntilMap.delete(key);

  if (liveCache.has(key)) {
    liveCache.delete(key);
  }
  while (liveCache.size >= MAX_CLIENT_TX_ENTRIES) {
    const oldest = liveCache.keys().next().value;
    if (oldest === undefined) break;
    liveCache.delete(oldest);
  }
  liveCache.set(key, value);
  schedulePersistLiveCache();
}

function setEphemeralPartialEntry(key: string, value: string): void {
  if (!value.trim()) return;
  if (ephemeralPartialCache.has(key)) {
    ephemeralPartialCache.delete(key);
  }
  while (ephemeralPartialCache.size >= MAX_PARTIAL_TX_ENTRIES) {
    const oldest = ephemeralPartialCache.keys().next().value;
    if (oldest === undefined) break;
    ephemeralPartialCache.delete(oldest);
  }
  ephemeralPartialCache.set(key, value);
}

function markIncompleteAttempt(key: string, originalText: string, translated?: string): boolean {
  const attempts = (retryCounts.get(key) ?? 0) + 1;
  retryCounts.set(key, attempts);
  failedUntilMap.set(key, Date.now() + (attempts >= MAX_RETRY_ATTEMPTS ? 60000 : 8000));

  if (
    typeof translated === "string" &&
    translated.trim() &&
    translated !== originalText &&
    countBengaliChars(translated) < countBengaliChars(originalText)
  ) {
    const prev = ephemeralPartialCache.get(key);
    if (prev !== translated) {
      setEphemeralPartialEntry(key, translated);
      return true;
    }
  }
  return false;
}

async function postTranslateChunk(
  items: Array<{ text: string; format: "text" | "html" }>
): Promise<string[]> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as { translations?: string[] };
      return Array.isArray(data.translations) ? data.translations : [];
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await new Promise((r) => globalThis.setTimeout(r, 250));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Translation failed");
}

async function translateChunkedLive(
  key: string,
  content: string,
  format: "text" | "html"
): Promise<void> {
  try {
    const blocks =
      format === "html"
        ? splitHtmlIntoBlocks(content, 4000)
        : splitTextIntoBlocks(content, 3500);
    const joiner = format === "html" ? "" : "\n";
    const results = [...blocks];

    // Translate each block in parallel waves of 4 for progressive UI rendering
    const CONCURRENCY = 4;
    let allClean = true;
    for (let i = 0; i < blocks.length; i += CONCURRENCY) {
      const waveIndices = blocks
        .slice(i, i + CONCURRENCY)
        .map((_, offset) => i + offset);

      await Promise.all(
        waveIndices.map(async (idx) => {
          const block = blocks[idx];
          if (!HAS_BENGALI_RE.test(block)) {
            results[idx] = toAsciiDigits(block);
            return;
          }
          const blockKey = `${format}:${block}`;
          const blockHit = liveCache.get(blockKey);
          if (blockHit !== undefined) {
            results[idx] = blockHit;
            return;
          }
          try {
            const translations = await postTranslateChunk([{ text: block, format }]);
            const out = translations[0];
            if (typeof out === "string" && out.trim()) {
              if (!HAS_BENGALI_RE.test(out)) {
                results[idx] = out;
                setLiveCacheEntry(blockKey, out);
              } else {
                allClean = false;
                if (countBengaliChars(out) < countBengaliChars(block)) {
                  results[idx] = out;
                }
              }
            } else {
              allClean = false;
            }
          } catch {
            allClean = false;
          }
        })
      );

      const snapshot = results.join(joiner);
      if (snapshot !== content) {
        if (!HAS_BENGALI_RE.test(snapshot)) {
          setLiveCacheEntry(key, snapshot);
        } else if (countBengaliChars(snapshot) < countBengaliChars(content)) {
          setEphemeralPartialEntry(key, snapshot);
        }
        notifyListeners();
      }
    }

    inFlightKeys.delete(key);
    const finalCombined = results.join(joiner);
    if (!allClean || HAS_BENGALI_RE.test(finalCombined)) {
      if (markIncompleteAttempt(key, content, finalCombined)) {
        notifyListeners();
      }
    } else if (finalCombined.trim()) {
      setLiveCacheEntry(key, finalCombined);
      notifyListeners();
    }
  } catch {
    inFlightKeys.delete(key);
    markIncompleteAttempt(key, content);
  }
}

async function flushTranslationQueue(): Promise<void> {
  if (pendingBatch.size === 0 || typeof fetch === "undefined") return;

  const allEntries = Array.from(pendingBatch.entries());
  pendingBatch.clear();

  const longItems: Array<[string, { text: string; format: "text" | "html" }]> = [];
  const regularEntries: Array<[string, { text: string; format: "text" | "html" }]> = [];

  for (const [key, item] of allEntries) {
    if (item.text.length > TRANSLATE_CHUNK_THRESHOLD) {
      longItems.push([key, item]);
    } else {
      regularEntries.push([key, item]);
    }
  }

  // Group regular items into up to 22 items / 24KB batches and dispatch them in parallel
  const chunks: Array<Array<[string, { text: string; format: "text" | "html" }]>> = [];
  let cursor = 0;
  while (cursor < regularEntries.length) {
    const chunk: Array<[string, { text: string; format: "text" | "html" }]> = [];
    let chunkChars = 0;
    while (cursor < regularEntries.length && chunk.length < 22) {
      const next = regularEntries[cursor];
      if (chunk.length > 0 && chunkChars + next[1].text.length > 24000) break;
      chunk.push(next);
      chunkChars += next[1].text.length;
      cursor++;
    }
    chunks.push(chunk);
  }

  const chunkTasks = chunks.map(async (chunk) => {
    try {
      const list = await postTranslateChunk(chunk.map(([, item]) => item));
      let changed = false;

      for (let i = 0; i < chunk.length; i++) {
        const [key, inputItem] = chunk[i];
        inFlightKeys.delete(key);
        const translated = list[i];
        if (
          typeof translated === "string" &&
          translated.trim() &&
          !HAS_BENGALI_RE.test(translated)
        ) {
          setLiveCacheEntry(key, translated);
          changed = true;
        } else if (markIncompleteAttempt(key, inputItem.text, translated)) {
          changed = true;
        }
      }

      if (changed) {
        notifyListeners();
      }
    } catch {
      for (const [key, inputItem] of chunk) {
        inFlightKeys.delete(key);
        markIncompleteAttempt(key, inputItem.text);
      }
    }
  });

  const longTasks = longItems.map(([key, item]) =>
    translateChunkedLive(key, item.text, item.format)
  );

  await Promise.all([...chunkTasks, ...longTasks]);
}

function enqueueLiveTranslation(text: string, format: "text" | "html"): void {
  if (typeof window === "undefined") return;
  const key = `${format}:${text}`;
  if (liveCache.has(key) || pendingBatch.has(key) || inFlightKeys.has(key)) return;
  if ((retryCounts.get(key) ?? 0) >= MAX_RETRY_ATTEMPTS) return;
  const cooldownUntil = failedUntilMap.get(key);
  if (cooldownUntil && Date.now() < cooldownUntil) return;

  inFlightKeys.add(key);
  pendingBatch.set(key, { text, format });
  if (!batchTimer) {
    batchTimer = globalThis.setTimeout(() => {
      batchTimer = null;
      void flushTranslationQueue();
    }, 16);
  }
}

export function isAutoTranslatorLoaded(): boolean {
  return loadedModule !== null;
}

export function subscribeAutoTranslator(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getTranslatorVersion(): number {
  return translatorVersion;
}

/**
 * Forces React component re-render whenever either the dictionary chunk finishes
 * loading OR any live `/api/translate` batch finishes resolving.
 * Works even inside `React.memo(...)` components such as SurahAyahCard.
 */
export function useTranslationVersion(): number {
  return useSyncExternalStore(
    subscribeAutoTranslator,
    getTranslatorVersion,
    () => 0
  );
}

export function preloadAutoTranslator(): Promise<void> {
  hydrateLiveCacheFromStorage();
  if (loadedModule) return Promise.resolve();
  if (!inFlightModulePromise) {
    inFlightModulePromise = import("./auto-translate").then((mod) => {
      const resolved: AutoTranslateModule = {
        instantTranslateBnToEn: mod.instantTranslateBnToEn,
        instantTranslateHtmlToEn: mod.instantTranslateHtmlToEn,
        translateSurahNameBnToEn: mod.translateSurahNameBnToEn,
        isExactBnToEnMatch: mod.isExactBnToEnMatch,
      };
      loadedModule = resolved;
      notifyListeners();
      return resolved;
    });
  }
  return inFlightModulePromise.then(() => undefined);
}

/**
 * Translates Bengali text to natural English using:
 * 1) 0ms persistent client cache (`localStorage` + RAM)
 * 2) 0ms verified exact dictionary match (`auto-translate.ts`)
 * 3) Live edge/DB-cached `/api/translate` multi-provider cascade without poisoning client cache
 */
export function instantTranslateBnToEnCached(input: string | null | undefined): string {
  const raw = String(input ?? "");
  if (!raw.trim() || !HAS_BENGALI_RE.test(raw)) {
    return toAsciiDigits(raw);
  }

  hydrateLiveCacheFromStorage();
  const key = `text:${raw}`;
  const cached = liveCache.get(key);
  if (cached !== undefined) {
    return cached;
  }

  if (loadedModule) {
    if (loadedModule.isExactBnToEnMatch?.(raw, "text")) {
      return loadedModule.instantTranslateBnToEn(raw);
    }
    const candidate = loadedModule.instantTranslateBnToEn(raw);
    if (!HAS_BENGALI_RE.test(candidate) && raw.length <= 45) {
      return candidate;
    }
  } else {
    void preloadAutoTranslator();
  }

  enqueueLiveTranslation(raw, "text");
  return ephemeralPartialCache.get(key) ?? toAsciiDigits(raw);
}

/**
 * Translates composite strings delimited by " • " segment by segment so each
 * category/author/label shares cache and exact dictionary lookups independently.
 */
export function instantTranslateDelimitedBnToEnCached(
  input: string | null | undefined,
  delimiter = " • "
): string {
  const raw = String(input ?? "");
  if (!raw.trim() || !HAS_BENGALI_RE.test(raw)) {
    return toAsciiDigits(raw);
  }
  if (!raw.includes(delimiter)) {
    return instantTranslateBnToEnCached(raw);
  }
  return raw
    .split(delimiter)
    .map((part) => instantTranslateBnToEnCached(part.trim()))
    .join(delimiter);
}

/**
 * Translates sanitized article/comment HTML to natural English while keeping HTML structure intact.
 */
export function instantTranslateHtmlToEnCached(html: string): string {
  if (!html || !HAS_BENGALI_RE.test(html)) {
    return toAsciiDigits(html);
  }

  hydrateLiveCacheFromStorage();
  const key = `html:${html}`;
  const cached = liveCache.get(key);
  if (cached !== undefined) {
    return cached;
  }

  if (loadedModule) {
    if (loadedModule.isExactBnToEnMatch?.(html, "html")) {
      return loadedModule.instantTranslateHtmlToEn(html);
    }
  } else {
    void preloadAutoTranslator();
  }

  enqueueLiveTranslation(html, "html");
  return ephemeralPartialCache.get(key) ?? toAsciiDigits(html);
}

export function translateSurahNameBnToEnCached(surahNumber: number, nameBn = ""): string {
  if (loadedModule) {
    return loadedModule.translateSurahNameBnToEn(surahNumber, nameBn);
  }
  return nameBn ? toAsciiDigits(nameBn) : `Surah ${surahNumber}`;
}
