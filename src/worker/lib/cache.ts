import type { Context } from "hono";
import type { AppEnv } from "./auth";

interface MemoryCacheEntry {
  body: string;
  contentType: string;
  cacheControl: string;
  byteLength: number;
  expiresAt: number;
}

const MAX_MEMORY_CACHE_ENTRIES = 250;
const MAX_MEMORY_ENTRY_BYTES = 6_000_000;
const MAX_MEMORY_TOTAL_BYTES = 45_000_000;
const isolateCache = new Map<string, MemoryCacheEntry>();
let isolateCacheTotalBytes = 0;

function deleteMemoryEntry(key: string): void {
  const existing = isolateCache.get(key);
  if (!existing) return;
  isolateCacheTotalBytes = Math.max(0, isolateCacheTotalBytes - existing.byteLength);
  isolateCache.delete(key);
}

function getMemoryCache(key: string): MemoryCacheEntry | null {
  const entry = isolateCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    deleteMemoryEntry(key);
    return null;
  }
  // Refresh LRU recency
  isolateCache.delete(key);
  isolateCache.set(key, entry);
  return entry;
}

function setMemoryCache(key: string, entry: Omit<MemoryCacheEntry, "byteLength">): void {
  const byteLength = entry.body.length;
  if (byteLength > MAX_MEMORY_ENTRY_BYTES) return;
  if (isolateCache.has(key)) {
    deleteMemoryEntry(key);
  }
  while (
    isolateCache.size > 0 &&
    (isolateCache.size >= MAX_MEMORY_CACHE_ENTRIES ||
      isolateCacheTotalBytes + byteLength > MAX_MEMORY_TOTAL_BYTES)
  ) {
    const oldestKey = isolateCache.keys().next().value;
    if (oldestKey === undefined) break;
    deleteMemoryEntry(oldestKey);
  }
  isolateCache.set(key, { ...entry, byteLength });
  isolateCacheTotalBytes += byteLength;
}

function getEdgeCache(): Cache | null {
  try {
    if (typeof caches !== "undefined" && caches?.default) {
      return caches.default;
    }
  } catch {
    // Ignore when Cache API is unavailable
  }
  return null;
}

const EDGE_CACHE_VERSION = "10";

function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    lower.startsWith("utm_") ||
    lower === "fbclid" ||
    lower === "gclid" ||
    lower === "msclkid" ||
    lower === "mc_cid" ||
    lower === "mc_eid"
  );
}

function buildSortedSearch(url: URL): string {
  const params = new URLSearchParams(url.search);
  const sorted = new URLSearchParams();
  for (const key of Array.from(params.keys()).sort()) {
    if (isTrackingParam(key)) continue;
    for (const value of params.getAll(key)) {
      sorted.append(key, value);
    }
  }
  sorted.set("_cv", EDGE_CACHE_VERSION);
  return sorted.toString();
}

function getIsolateCacheKey(rawUrl: string): string {
  const url = new URL(rawUrl, "https://www.amilussalihat.org");
  return `${url.pathname}?${buildSortedSearch(url)}`;
}

function normalizeCacheUrl(rawUrl: string): string {
  const url = new URL(rawUrl);
  url.search = buildSortedSearch(url);
  return url.toString();
}

export interface EdgeCacheOptions {
  /** Browser max-age override in seconds (defaults to 0 so F5 reloads & cache purges reflect immediately while Edge s-maxage handles CDN caching) */
  browserMaxAge?: number;
}

/**
 * Caches public GET responses in L1 Worker isolate RAM and L2 Cloudflare Edge Cache
 * to eliminate redundant D1 SQLite row reads.
 */
export async function withEdgeCache(
  c: Context<AppEnv>,
  ttlSeconds: number,
  compute: () => Promise<Response>,
  options: EdgeCacheOptions = {}
): Promise<Response> {
  const isHead = c.req.method === "HEAD";
  if (c.req.method !== "GET" && !isHead) {
    return compute();
  }

  const isolateKey = getIsolateCacheKey(c.req.url);
  const normalizedUrl = normalizeCacheUrl(c.req.url);

  // L1: Warm Worker isolate in-memory LRU cache shared across custom domain & workers.dev (0ms, 0 DB reads)
  const memHit = getMemoryCache(isolateKey);
  if (memHit) {
    return new Response(isHead ? null : memHit.body, {
      status: 200,
      headers: {
        "Content-Type": memHit.contentType,
        "Cache-Control": memHit.cacheControl,
        "X-Edge-Cache": "HIT",
        "X-Cache-Layer": "L1-ISOLATE",
      },
    });
  }

  const cache = getEdgeCache();
  const cacheKey = new Request(normalizedUrl, { method: "GET" });

  // L2: Cloudflare Edge Cache API
  if (cache) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const bodyText = await cached.text();
        const contentType = cached.headers.get("Content-Type") || "application/json; charset=utf-8";
        const cacheControl =
          cached.headers.get("Cache-Control") ||
          `public, max-age=${options.browserMaxAge ?? 0}, s-maxage=${ttlSeconds}`;
        setMemoryCache(isolateKey, {
          body: bodyText,
          contentType,
          cacheControl,
          expiresAt: Date.now() + Math.min(ttlSeconds, 21600) * 1000,
        });
        return new Response(isHead ? null : bodyText, {
          status: 200,
          headers: {
            "Content-Type": contentType,
            "Cache-Control": cacheControl,
            "X-Edge-Cache": "HIT",
            "X-Cache-Layer": "L2-EDGE",
          },
        });
      }
    } catch {
      // Fallback cleanly to live query
    }
  }

  const fresh = await compute();
  if (fresh.status === 200) {
    const browserTtl = options.browserMaxAge ?? 0;
    const cacheControl = `public, max-age=${browserTtl}, s-maxage=${ttlSeconds}, stale-while-revalidate=${Math.max(ttlSeconds, 3600)}`;
    const bodyText = await fresh.text();
    const contentType = fresh.headers.get("Content-Type") || "application/json; charset=utf-8";

    setMemoryCache(isolateKey, {
      body: bodyText,
      contentType,
      cacheControl,
      expiresAt: Date.now() + Math.min(ttlSeconds, 21600) * 1000,
    });

    const toStore = new Response(bodyText, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": cacheControl,
        "X-Edge-Cache": "MISS",
        "X-Cache-Layer": "ORIGIN",
      },
    });

    if (cache) {
      try {
        await cache.put(cacheKey, toStore.clone());
      } catch {
        // Ignore cache put errors
      }
    }
    if (isHead) {
      return new Response(null, {
        status: 200,
        headers: toStore.headers,
      });
    }
    return toStore;
  }

  return fresh;
}

export async function purgeEdgeCache(
  c: Context<AppEnv>,
  relativePaths: string[],
  prefixes: string[] = []
): Promise<void> {
  // Always clear matching L1 Worker isolate cache entries immediately
  for (const existingKey of Array.from(isolateCache.keys())) {
    try {
      const u = new URL(existingKey, "https://www.amilussalihat.org");
      if (prefixes.some((p) => u.pathname.startsWith(p))) {
        deleteMemoryEntry(existingKey);
      }
    } catch {
      // Ignore malformed key
    }
  }

  const cache = getEdgeCache();
  let currentOrigin: string;
  try {
    currentOrigin = new URL(c.req.url).origin;
  } catch {
    return;
  }

  const originsToPurge =
    currentOrigin === "https://www.amilussalihat.org"
      ? [currentOrigin]
      : [currentOrigin, "https://www.amilussalihat.org"];

  await Promise.all(
    relativePaths.map(async (path) => {
      try {
        deleteMemoryEntry(getIsolateCacheKey(path));
        if (cache) {
          await Promise.all(
            originsToPurge.map((origin) => {
              const target = normalizeCacheUrl(new URL(path, origin).toString());
              return cache.delete(new Request(target, { method: "GET" })).catch(() => {});
            })
          );
        }
      } catch {
        // Ignore single delete failures
      }
    })
  );
}
