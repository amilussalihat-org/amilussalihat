import type {
  Article,
  DonationFund,
  SocialActivity,
  Surah,
  TranslationSource,
} from "../../shared/types";
import {
  getPreviewBucketForSurah,
  hasEffectiveSurahOverlay,
  hasSurahHeadChunk,
  HEAD_CHUNK_AYAH_COUNT,
  mergeSurahWithOverlay,
  type StaticAyahPreviewMap,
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

// Clean any legacy sessionStorage cache entries so reloads reflect fresh Edge/D1 updates immediately
if (typeof sessionStorage !== "undefined") {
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
  if (/^\/api\/(?:surahs|translations)(?:\/|\?|$)/.test(path)) {
    return 30 * 60 * 1000;
  }
  if (/^\/api\/(?:search|articles|funds|activities|health|ayahs\/by-keys)(?:\/|\?|$)/.test(path)) {
    return 5 * 60 * 1000;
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

  const reqPromise = fetch(staticPath, {
    credentials: "same-origin",
    cache: "default",
  })
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`Static asset HTTP ${res.status} for ${staticPath}`);
      }
      const json = (await res.json()) as T;
      if (staticAssetCache.size >= MAX_STATIC_CACHE_ENTRIES) {
        const oldest = staticAssetCache.keys().next().value;
        if (oldest !== undefined) staticAssetCache.delete(oldest);
      }
      staticAssetCache.set(staticPath, json);
      return json;
    })
    .finally(() => {
      staticAssetInFlight.delete(staticPath);
    });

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
      forceRefresh ? { cache: "no-store" } : {}
    );
  } catch {
    return null;
  }
}

interface SiteFallbackBundle {
  articles: Article[];
  categories: string[];
  funds: DonationFund[];
  total_raised: number;
  activities: SocialActivity[];
  stats: Record<string, number>;
}

async function resolveStaticFallbackFor503(input: string): Promise<unknown | undefined> {
  try {
    const u = new URL(input, typeof window !== "undefined" ? window.location.origin : "https://local");
    const path = u.pathname;

    if (path === "/api/surahs") {
      const data = await fetchStaticJson<{ surahs: Surah[] }>("/data/surahs/index.json");
      const q = (u.searchParams.get("q") ?? "").trim().toLowerCase();
      const place = (u.searchParams.get("place") ?? "").trim().toLowerCase();
      const filtered = data.surahs.filter((s) => {
        if ((place === "makkah" || place === "madinah") && s.revelation_place !== place) {
          return false;
        }
        if (!q) return true;
        return (
          String(s.surah_number) === q ||
          s.name_simple.toLowerCase().includes(q) ||
          s.name_english.toLowerCase().includes(q) ||
          s.name_bengali.toLowerCase().includes(q) ||
          s.name_arabic.includes(q)
        );
      });
      return { surahs: filtered };
    }

    const surahMatch = path.match(/^\/api\/surahs\/(\d+)$/);
    if (surahMatch) {
      const num = Number.parseInt(surahMatch[1], 10);
      if (num >= 1 && num <= 114) {
        return await fetchStaticJson<StaticSurahBundle>(`/data/surahs/${num}.json`);
      }
    }

    if (path === "/api/translations") {
      return await fetchStaticJson<{ translations: TranslationSource[] }>("/data/translations.json");
    }

    if (path === "/api/ayahs/by-keys") {
      const rawKeys = (u.searchParams.get("keys") ?? "")
        .split(",")
        .map((k) => k.trim())
        .filter((k) => /^\d{1,3}:\d{1,3}$/.test(k));
      const buckets = Array.from(
        new Set(
          rawKeys
            .map((k) => Number.parseInt(k.split(":")[0], 10))
            .filter((n) => n >= 1 && n <= 114)
            .map((n) => getPreviewBucketForSurah(n))
        )
      );
      const shards = await Promise.all(
        buckets.map((b) => fetchStaticJson<StaticAyahPreviewMap>(`/data/previews/${b}.json`))
      );
      const byKey: StaticAyahPreviewMap = Object.assign({}, ...shards);
      const ayahs = rawKeys
        .map((k) => {
          const entry = byKey[k];
          if (!entry) return null;
          const [sStr, aStr] = k.split(":");
          return {
            verse_key: k,
            surah_number: Number.parseInt(sStr, 10),
            ayah_number: Number.parseInt(aStr, 10),
            arabic_text: entry.a,
            translation_bn: entry.b,
            translation_en: entry.e,
            amilus_bn: entry.cb ?? "",
            amilus_en: entry.ce ?? "",
          };
        })
        .filter((a): a is NonNullable<typeof a> => a !== null);
      return { ayahs };
    }

    if (path === "/api/articles") {
      const fallback = await fetchStaticJson<SiteFallbackBundle>("/data/site-fallback.json");
      const category = (u.searchParams.get("category") ?? "").trim();
      const q = (u.searchParams.get("q") ?? "").trim().toLowerCase();
      const limit = Number.parseInt(u.searchParams.get("limit") ?? "20", 10) || 20;
      const offset = Number.parseInt(u.searchParams.get("offset") ?? "0", 10) || 0;
      const list = fallback.articles.filter((a) => {
        if (category && category !== "all" && a.category !== category) return false;
        if (!q) return true;
        return (
          a.title.toLowerCase().includes(q) ||
          a.title_bn.toLowerCase().includes(q) ||
          a.excerpt.toLowerCase().includes(q) ||
          a.content.toLowerCase().includes(q)
        );
      });
      return {
        articles: list.slice(offset, offset + limit),
        categories: fallback.categories,
      };
    }

    const articleSlugMatch = path.match(/^\/api\/articles\/([^/]+)$/);
    if (articleSlugMatch) {
      const slug = decodeURIComponent(articleSlugMatch[1]);
      const fallback = await fetchStaticJson<SiteFallbackBundle>("/data/site-fallback.json");
      const found = fallback.articles.find((a) => a.slug === slug);
      if (found) return { article: found };
    }

    if (path === "/api/funds") {
      const fallback = await fetchStaticJson<SiteFallbackBundle>("/data/site-fallback.json");
      const featured = u.searchParams.get("featured") === "1";
      return {
        funds: featured ? fallback.funds.filter((f) => f.is_featured === 1) : fallback.funds,
        summary: { total_raised: fallback.total_raised },
      };
    }

    const fundSlugMatch = path.match(/^\/api\/funds\/([^/]+)$/);
    if (fundSlugMatch) {
      const slug = decodeURIComponent(fundSlugMatch[1]);
      const fallback = await fetchStaticJson<SiteFallbackBundle>("/data/site-fallback.json");
      const fund = fallback.funds.find((f) => f.slug === slug);
      if (fund) {
        return {
          fund,
          activities: fallback.activities.filter((act) => act.fund_slug === slug),
        };
      }
    }

    if (path === "/api/activities") {
      const fallback = await fetchStaticJson<SiteFallbackBundle>("/data/site-fallback.json");
      const featured = u.searchParams.get("featured") === "1";
      return {
        activities: featured
          ? fallback.activities.filter((a) => a.is_featured === 1)
          : fallback.activities,
      };
    }

    if (path === "/api/health") {
      const fallback = await fetchStaticJson<SiteFallbackBundle>("/data/site-fallback.json");
      return { ok: true, database: "static-fallback", counts: fallback.stats };
    }

    if (path === "/api/search") {
      const q = (u.searchParams.get("q") ?? "").trim();
      const [surahIdx, fallback] = await Promise.all([
        fetchStaticJson<{ surahs: Surah[] }>("/data/surahs/index.json"),
        fetchStaticJson<SiteFallbackBundle>("/data/site-fallback.json"),
      ]);
      const qLower = q.toLowerCase();
      if (/^\d{1,3}:\d{1,3}$/.test(q)) {
        const sNum = Number.parseInt(q.split(":")[0], 10);
        if (sNum >= 1 && sNum <= 114) {
          const b = await fetchStaticJson<StaticSurahBundle>(`/data/surahs/${sNum}.json`);
          const ayah = b.ayahs.find((a) => a.verse_key === q);
          return {
            surahs: [],
            ayahs: ayah
              ? [
                  {
                    ...ayah,
                    surah_name_simple: b.surah.name_simple,
                    surah_name_bengali: b.surah.name_bengali,
                    surah_name_arabic: b.surah.name_arabic,
                  },
                ]
              : [],
            articles: [],
          };
        }
      }
      const surahs = surahIdx.surahs
        .filter(
          (s) =>
            String(s.surah_number) === qLower ||
            s.name_simple.toLowerCase().includes(qLower) ||
            s.name_english.toLowerCase().includes(qLower) ||
            s.name_bengali.toLowerCase().includes(qLower) ||
            s.name_arabic.includes(q)
        )
        .slice(0, 12);
      const articles = fallback.articles
        .filter(
          (a) =>
            a.title.toLowerCase().includes(qLower) ||
            a.title_bn.toLowerCase().includes(qLower) ||
            a.excerpt.toLowerCase().includes(qLower)
        )
        .slice(0, 10);
      return { surahs, ayahs: [], articles };
    }
  } catch {
    // Ignore fallback errors and let original HTTP error propagate
  }
  return undefined;
}

export async function apiFetch<T>(
  input: string,
  init: RequestInit = {}
): Promise<T> {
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

  const res = await fetch(input, {
    ...init,
    headers,
    credentials: "same-origin",
    cache: init.cache ?? "no-store",
  });

  if (!res.ok && res.status === 503 && method === "GET" && !onAdminRoute) {
    const fallbackData = await resolveStaticFallbackFor503(input);
    if (fallbackData !== undefined) {
      if (ttlMs > 0) writeClientCache(input, fallbackData, ttlMs);
      return fallbackData as T;
    }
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
