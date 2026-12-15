import { useSyncExternalStore } from "react";
import { toAsciiDigits, localizeDigits } from "./digits";

export { toAsciiDigits, localizeDigits };

interface AutoTranslateModule {
  instantTranslateBnToEn: (input: string) => string;
  instantTranslateHtmlToEn: (html: string) => string;
  translateSurahNameBnToEn: (surahNumber: number, nameBn: string) => string;
  isExactBnToEnMatch?: (input: string, format?: "text" | "html") => boolean;
}

const HAS_BENGALI_RE = /[\u0980-\u09FF]/;
const LIVE_CACHE_STORAGE_KEY = "amilus_live_en_tx_v2";
const MAX_CLIENT_TX_ENTRIES = 350;
const MAX_PERSIST_ENTRY_CHARS = 32000;
const MAX_PERSIST_TOTAL_CHARS = 450000;
const LONG_HTML_SPLIT_THRESHOLD = 4500;

let loadedModule: AutoTranslateModule | null = null;
let inFlightModulePromise: Promise<AutoTranslateModule> | null = null;
let translatorVersion = 0;

const listeners = new Set<() => void>();
const liveCache = new Map<string, string>();
const pendingBatch = new Map<string, { text: string; format: "text" | "html" }>();
const inFlightKeys = new Set<string>();
const failedUntilMap = new Map<string, number>();

let batchTimer: ReturnType<typeof setTimeout> | null = null;
let storageHydrated = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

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
        typeof entry[1] === "string"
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

/**
 * Splits long article HTML cleanly on top-level block closing tags (`</p>`, `</h3>`, `</ul>`, etc.)
 * so long 30-min articles translate in parallel ~12KB chunks with zero truncation or payload cap errors.
 */
function splitHtmlIntoBlocks(html: string, targetChars = 4000): string[] {
  const parts = html.split(/(<\/(?:p|h[1-6]|li|ul|ol|blockquote|div|pre|table)>|<hr\s*\/?>)/gi);
  const blocks: string[] = [];
  let buf = "";

  for (let i = 0; i < parts.length; i++) {
    const piece = parts[i];
    if (!piece) continue;
    if (buf.length > 0 && buf.length + piece.length > targetChars && piece.startsWith("</")) {
      buf += piece;
      blocks.push(buf);
      buf = "";
    } else if (buf.length > targetChars && !piece.startsWith("</")) {
      blocks.push(buf);
      buf = piece;
    } else {
      buf += piece;
    }
  }
  if (buf) blocks.push(buf);
  return blocks.length > 0 ? blocks : [html];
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

async function translateLongHtmlLive(key: string, html: string): Promise<void> {
  try {
    // Keep each block ~4KB so each /api/translate call needs only 1-2 upstream requests and never hits timeout/socket limits
    const blocks = splitHtmlIntoBlocks(html, 4000);
    const results = [...blocks];

    // Translate each block independently in parallel waves of 4 (progressive UI update per wave)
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
          const blockKey = `html:${block}`;
          const blockHit = liveCache.get(blockKey);
          if (blockHit !== undefined) {
            results[idx] = blockHit;
            return;
          }
          try {
            const translations = await postTranslateChunk([{ text: block, format: "html" }]);
            const out = translations[0];
            if (typeof out === "string" && out.trim()) {
              results[idx] = out;
              if (!HAS_BENGALI_RE.test(out)) {
                setLiveCacheEntry(blockKey, out);
              } else {
                allClean = false;
              }
            } else {
              allClean = false;
            }
          } catch {
            allClean = false;
          }
        })
      );

      const snapshot = results.join("");
      if (snapshot !== html) {
        setLiveCacheEntry(key, snapshot);
        notifyListeners();
      }
    }

    inFlightKeys.delete(key);
    const finalCombined = results.join("");
    if (finalCombined.trim() && finalCombined !== html) {
      setLiveCacheEntry(key, finalCombined);
      notifyListeners();
    }
    if (!allClean || HAS_BENGALI_RE.test(finalCombined)) {
      failedUntilMap.set(key, Date.now() + 8000);
    }
  } catch {
    inFlightKeys.delete(key);
    failedUntilMap.set(key, Date.now() + 8000);
  }
}

async function flushTranslationQueue(): Promise<void> {
  if (pendingBatch.size === 0 || typeof fetch === "undefined") return;

  const allEntries = Array.from(pendingBatch.entries());
  pendingBatch.clear();

  const longHtmlItems: Array<[string, string]> = [];
  const regularEntries: Array<[string, { text: string; format: "text" | "html" }]> = [];

  for (const [key, item] of allEntries) {
    if (item.format === "html" && item.text.length > LONG_HTML_SPLIT_THRESHOLD) {
      longHtmlItems.push([key, item.text]);
    } else {
      regularEntries.push([key, item]);
    }
  }

  // Group regular items into up to ~20 items / 24KB batches and dispatch them in parallel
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
        if (typeof translated === "string" && translated.trim() && translated !== inputItem.text) {
          setLiveCacheEntry(key, translated);
          changed = true;
        } else {
          failedUntilMap.set(key, Date.now() + 15000);
        }
      }

      if (changed) {
        notifyListeners();
      }
    } catch {
      const retryAt = Date.now() + 15000;
      for (const [key] of chunk) {
        inFlightKeys.delete(key);
        failedUntilMap.set(key, retryAt);
      }
    }
  });

  const longHtmlTasks = longHtmlItems.map(([key, html]) => translateLongHtmlLive(key, html));

  await Promise.all([...chunkTasks, ...longHtmlTasks]);
}

function enqueueLiveTranslation(text: string, format: "text" | "html"): void {
  if (typeof window === "undefined") return;
  const key = `${format}:${text}`;
  if (liveCache.has(key) || pendingBatch.has(key) || inFlightKeys.has(key)) return;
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
 * 3) Live edge-cached `/api/translate` batching without producing broken Benglish soup.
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
  return toAsciiDigits(raw);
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
  return toAsciiDigits(html);
}

export function translateSurahNameBnToEnCached(surahNumber: number, nameBn = ""): string {
  if (loadedModule) {
    return loadedModule.translateSurahNameBnToEn(surahNumber, nameBn);
  }
  return nameBn ? toAsciiDigits(nameBn) : `Surah ${surahNumber}`;
}
