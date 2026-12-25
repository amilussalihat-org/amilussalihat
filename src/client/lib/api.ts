import {
  hasEffectiveSurahOverlay,
  hasSurahHeadChunk,
  HEAD_CHUNK_AYAH_COUNT,
  mergeSurahWithOverlay,
  type StaticSurahBundle,
  type SurahOverlayResponse,
} from "../../shared/quran-overlay";

export {
  hasEffectiveSurahOverlay,
  hasSurahHeadChunk,
  HEAD_CHUNK_AYAH_COUNT,
  mergeSurahWithOverlay,
  type StaticSurahBundle,
  type SurahOverlayResponse,
};

export interface OverlayManifestResponse {
  flaggedSurahs: number[];
  customSurahs: number[];
  fullEditSurahs: number[];
  versions?: Record<string, string>;
}

interface ClientCacheEntry {
  data: unknown;
  expiresAt: number;
}

const LEGACY_SESSION_PREFIX = "amilus_api_v1:";
const clientCache = new Map<string, ClientCacheEntry>();
const staticAssetCache = new Map<string, unknown>();
const staticAssetInFlight = new Map<string, Promise<unknown>>();
const MAX_CLIENT_CACHE_ENTRIES = 80;
const MAX_STATIC_CACHE_ENTRIES = 50;

let cleanedLegacyStorage = false;
function cleanupLegacySessionStorage(): void {
  if (cleanedLegacyStorage || typeof sessionStorage === "undefined") return;
  cleanedLegacyStorage = true;
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(LEGACY_SESSION_PREFIX)) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

function getClientCacheTtlMs(path: string): number {
  if (path.includes("fresh=1")) {
    return 0;
  }
  if (/^\/api\/surahs\/overlay-manifest(?:\?|$)/.test(path)) {
    return 0;
  }
  if (/^\/api\/surahs\/\d+\/overlay(?:\?|$)/.test(path)) {
    return /[?&]v=/.test(path) ? 10 * 60 * 1000 : 0;
  }
  if (/^\/api\/(?:surahs|translations)(?:\/|\?|$)/.test(path)) {
    return 60 * 60 * 1000;
  }
  if (/^\/api\/(?:notifications|search|articles|funds|activities|health|home|ayahs\/by-keys)(?:\/|\?|$)/.test(path)) {
    return 10 * 60 * 1000;
  }
  return 0;
}

function readClientCache(key: string): unknown | undefined {
  const now = Date.now();
  const mem = clientCache.get(key);
  if (mem) {
    if (mem.expiresAt > now) {
      return mem.data;
    }
    clientCache.delete(key);
  }
  return undefined;
}

function writeClientCache(key: string, data: unknown, ttlMs: number): void {
  if (ttlMs <= 0) return;
  const entry: ClientCacheEntry = { data, expiresAt: Date.now() + ttlMs };
  if (clientCache.size >= MAX_CLIENT_CACHE_ENTRIES) {
    const oldest = clientCache.keys().next().value;
    if (oldest !== undefined) clientCache.delete(oldest);
  }
  clientCache.set(key, entry);
}

export function clearClientApiCache(): void {
  clientCache.clear();
}

/**
 * Fetches immutable static JSON directly from Cloudflare Static Assets CDN (0 D1 reads),
 * deduplicating concurrent requests and keeping a bounded LRU cache.
 */
export async function fetchStaticJson<T>(staticPath: string): Promise<T> {
  const cached = staticAssetCache.get(staticPath);
  if (cached !== undefined) {
    staticAssetCache.delete(staticPath);
    staticAssetCache.set(staticPath, cached);
    return cached as T;
  }

  const pending = staticAssetInFlight.get(staticPath);
  if (pending) {
    return pending as Promise<T>;
  }

  const reqPromise = (async () => {
    try {
      const res = await fetch(staticPath, {
        credentials: "same-origin",
      });
      if (!res.ok) {
        throw new Error(`Static asset HTTP ${res.status} for ${staticPath}`);
      }
      if (typeof caches !== "undefined") {
        const clone = res.clone();
        void caches
          .open("amilus-quran-data-v1")
          .then((cache) => cache.put(staticPath, clone))
          .catch(() => {});
      }
      const json = (await res.json()) as T;
      if (staticAssetCache.size >= MAX_STATIC_CACHE_ENTRIES) {
        const oldest = staticAssetCache.keys().next().value;
        if (oldest !== undefined) staticAssetCache.delete(oldest);
      }
      staticAssetCache.set(staticPath, json);
      return json;
    } catch (err) {
      if (typeof caches !== "undefined") {
        try {
          const dataCache = await caches.open("amilus-quran-data-v1");
          const cached =
            (await dataCache.match(staticPath)) || (await caches.match(staticPath));
          if (cached && cached.ok) {
            const json = (await cached.json()) as T;
            staticAssetCache.set(staticPath, json);
            return json;
          }
        } catch {
          // Ignore cache read error
        }
      }
      throw err;
    } finally {
      staticAssetInFlight.delete(staticPath);
    }
  })();

  staticAssetInFlight.set(staticPath, reqPromise);
  return reqPromise;
}

/**
 * Warms static JSON cache on link hover/touch/focus so opening a Surah feels instant.
 */
export function prefetchSurah(surahNum: number): void {
  if (!Number.isInteger(surahNum) || surahNum < 1 || surahNum > 114) return;
  const targetPath = hasSurahHeadChunk(surahNum)
    ? `/data/surahs/${surahNum}.head.json`
    : `/data/surahs/${surahNum}.json`;
  void fetchStaticJson(targetPath).catch(() => {});
}

export async function fetchOverlayManifest(
  forceRefresh = false
): Promise<OverlayManifestResponse | null> {
  try {
    return await apiFetch<OverlayManifestResponse>(
      "/api/surahs/overlay-manifest",
      forceRefresh ? { cache: "no-store" } : { cache: "no-store" }
    );
  } catch {
    return null;
  }
}

export async function apiFetch<T>(
  input: string,
  init: RequestInit = {}
): Promise<T> {
  cleanupLegacySessionStorage();
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const method = (init.method ?? "GET").toUpperCase();
  const isDynamicEndpoint =
    /^\/api\/(?:auth|member|admin|comments|donations\/lookup)(?:\/|\?|$)/.test(input);
  const onAdminRoute =
    typeof window !== "undefined" && window.location.pathname.startsWith("/admin");

  if (method !== "GET") {
    clearClientApiCache();
  }

  const ttlMs =
    method === "GET" &&
    !isDynamicEndpoint &&
    !onAdminRoute &&
    init.cache !== "no-store" &&
    init.cache !== "reload"
      ? getClientCacheTtlMs(input)
      : 0;

  if (ttlMs > 0) {
    const hit = readClientCache(input);
    if (hit !== undefined) {
      return hit as T;
    }
  }

  let res: Response | null = null;
  let fetchError: unknown = null;
  try {
    res = await fetch(input, {
      ...init,
      headers,
      credentials: "same-origin",
      cache: init.cache ?? "no-store",
    });
  } catch (err) {
    fetchError = err;
  }

  if ((!res || res.status === 503) && method === "GET" && !onAdminRoute) {
    const { resolveStaticFallbackFor503 } = await import("./api-fallback");
    const fallbackData = await resolveStaticFallbackFor503(input);
    if (fallbackData !== undefined) {
      if (ttlMs > 0) writeClientCache(input, fallbackData, ttlMs);
      return fallbackData as T;
    }
  }

  if (!res) {
    throw fetchError instanceof Error ? fetchError : new Error("Network request failed");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  if (ttlMs > 0) {
    writeClientCache(input, data, ttlMs);
  }

  return data as T;
}
