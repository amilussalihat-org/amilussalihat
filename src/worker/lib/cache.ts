import type { Context } from "hono";
import type { AppEnv } from "./auth";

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

const EDGE_CACHE_VERSION = "2";

function normalizeCacheUrl(rawUrl: string): string {
  const url = new URL(rawUrl);
  const params = new URLSearchParams(url.search);
  const sorted = new URLSearchParams();
  for (const key of Array.from(params.keys()).sort()) {
    for (const value of params.getAll(key)) {
      sorted.append(key, value);
    }
  }
  sorted.set("_cv", EDGE_CACHE_VERSION);
  url.search = sorted.toString();
  return url.toString();
}

/**
 * Caches public GET responses at the Cloudflare Edge to minimize D1 row reads.
 */
export async function withEdgeCache(
  c: Context<AppEnv>,
  ttlSeconds: number,
  compute: () => Promise<Response>
): Promise<Response> {
  const cache = getEdgeCache();
  if (!cache || c.req.method !== "GET") {
    return compute();
  }

  const cacheKey = new Request(normalizeCacheUrl(c.req.url), { method: "GET" });
  try {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const hitRes = new Response(cached.body, cached);
      hitRes.headers.set("X-Edge-Cache", "HIT");
      return hitRes;
    }
  } catch {
    // Fallback cleanly to live query
  }

  const fresh = await compute();
  if (fresh.status === 200) {
    const toReturn = new Response(fresh.body, fresh);
    toReturn.headers.set(
      "Cache-Control",
      `public, max-age=${Math.min(60, ttlSeconds)}, s-maxage=${ttlSeconds}`
    );
    toReturn.headers.set("X-Edge-Cache", "MISS");
    try {
      await cache.put(cacheKey, toReturn.clone());
    } catch {
      // Ignore cache put errors
    }
    return toReturn;
  }

  return fresh;
}

export async function purgeEdgeCache(
  c: Context<AppEnv>,
  relativePaths: string[]
): Promise<void> {
  const cache = getEdgeCache();
  if (!cache) return;
  let origin: string;
  try {
    origin = new URL(c.req.url).origin;
  } catch {
    return;
  }

  await Promise.all(
    relativePaths.map(async (path) => {
      try {
        const target = normalizeCacheUrl(new URL(path, origin).toString());
        await cache.delete(new Request(target, { method: "GET" }));
      } catch {
        // Ignore single delete failures
      }
    })
  );
}
