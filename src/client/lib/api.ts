import type {
  Article,
  Ayah,
  AyahTranslation,
  AyahWord,
  DonationFund,
  SocialActivity,
  Surah,
  TranslationSource,
} from "../../shared/types";

interface ClientCacheEntry {
  data: unknown;
  expiresAt: number;
}

const LEGACY_SESSION_PREFIX = "amilus_api_v1:";
const clientCache = new Map<string, ClientCacheEntry>();
const staticAssetCache = new Map<string, unknown>();
const MAX_CLIENT_CACHE_ENTRIES = 80;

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
 * Fetches immutable static JSON directly from Cloudflare Static Assets CDN (0 D1 reads).
 */
export async function fetchStaticJson<T>(staticPath: string): Promise<T> {
  const cached = staticAssetCache.get(staticPath);
  if (cached !== undefined) {
    return cached as T;
  }
  const res = await fetch(staticPath, {
    credentials: "same-origin",
    cache: "default",
  });
  if (!res.ok) {
    throw new Error(`Static asset HTTP ${res.status} for ${staticPath}`);
  }
  const json = (await res.json()) as T;
  staticAssetCache.set(staticPath, json);
  return json;
}

export interface StaticSurahBundle {
  surah: Surah;
  ayahs: Ayah[];
  translation_sources: TranslationSource[];
  source: string;
}

export interface SurahOverlayResponse {
  surah: Surah | null;
  translation_sources: TranslationSource[];
  custom_translations: Array<{
    ayah_number: number;
    source_slug: string;
    language: "bn" | "en";
    translation_text: string;
  }>;
  edited_ayahs: Array<{
    id: number;
    ayah_number: number;
    arabic_text: string;
    transliteration: string;
    transliteration_bn: string;
    translation_bn: string;
    translation_en: string;
    tafsir_note_bn: string;
    tafsir_note_en: string;
    updated_at?: string;
  }>;
  edited_words: AyahWord[] | null;
  has_full_edits: boolean;
}

/**
 * Merges tiny custom D1 edits (Amilus Salihat + Admin edits) on top of static CDN Surah JSON.
 */
export function mergeSurahWithOverlay(
  base: StaticSurahBundle,
  overlay: SurahOverlayResponse | null | undefined
): StaticSurahBundle {
  if (!overlay) return base;

  const translationSources =
    overlay.translation_sources?.length > 0 ? overlay.translation_sources : base.translation_sources;
  const sourceBySlug = new Map(translationSources.map((s) => [s.slug, s]));
  const orderIndex = new Map(translationSources.map((s, idx) => [`${s.language}:${s.slug}`, idx]));

  const customByAyah = new Map<number, typeof overlay.custom_translations>();
  for (const row of overlay.custom_translations ?? []) {
    const arr = customByAyah.get(row.ayah_number) ?? [];
    arr.push(row);
    customByAyah.set(row.ayah_number, arr);
  }

  const editedAyahByNum = new Map((overlay.edited_ayahs ?? []).map((a) => [a.ayah_number, a]));
  const wordsByAyah = new Map<number, AyahWord[]>();
  if (overlay.has_full_edits && overlay.edited_words) {
    for (const w of overlay.edited_words) {
      const arr = wordsByAyah.get(w.ayah_number) ?? [];
      arr.push(w);
      wordsByAyah.set(w.ayah_number, arr);
    }
  }

  const mergedAyahs = base.ayahs.map((a) => {
    const edited = editedAyahByNum.get(a.ayah_number);
    const customRows = customByAyah.get(a.ayah_number);
    const editedWords = wordsByAyah.get(a.ayah_number);

    let translations = a.translations ?? [];
    if (customRows && customRows.length > 0) {
      const bySlug = new Map<string, AyahTranslation>(
        translations.map((t) => [t.source_slug, t])
      );
      for (const c of customRows) {
        const meta = sourceBySlug.get(c.source_slug);
        if (!meta) continue;
        bySlug.set(c.source_slug, {
          source_slug: c.source_slug,
          language: c.language,
          name_bn: meta.name_bn,
          name_en: meta.name_en,
          author_bn: meta.author_bn,
          author_en: meta.author_en,
          translation_text: c.translation_text,
        });
      }
      translations = Array.from(bySlug.values()).sort((x, y) => {
        const ix = orderIndex.get(`${x.language}:${x.source_slug}`) ?? 999;
        const iy = orderIndex.get(`${y.language}:${y.source_slug}`) ?? 999;
        return ix - iy;
      });
    }

    return {
      ...a,
      ...(edited ?? {}),
      words: editedWords && editedWords.length > 0 ? editedWords : a.words,
      translations,
    };
  });

  return {
    surah: overlay.surah ?? base.surah,
    ayahs: mergedAyahs,
    translation_sources: translationSources,
    source: "static+overlay",
  };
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
      const surahNums = Array.from(
        new Set(rawKeys.map((k) => Number.parseInt(k.split(":")[0], 10)))
      ).filter((n) => n >= 1 && n <= 114);
      const bundles = await Promise.all(
        surahNums.map((n) => fetchStaticJson<StaticSurahBundle>(`/data/surahs/${n}.json`))
      );
      const byKey = new Map<string, Ayah>();
      for (const b of bundles) {
        for (const a of b.ayahs) byKey.set(a.verse_key, a);
      }
      const ayahs = rawKeys
        .map((k) => byKey.get(k))
        .filter((a): a is Ayah => Boolean(a))
        .map((a) => ({
          verse_key: a.verse_key,
          surah_number: a.surah_number,
          ayah_number: a.ayah_number,
          arabic_text: a.arabic_text,
          translation_bn: a.translation_bn,
          translation_en: a.translation_en,
          amilus_bn:
            a.translations?.find((t) => t.source_slug === "amilus_bn")?.translation_text ?? "",
          amilus_en:
            a.translations?.find((t) => t.source_slug === "amilus_en")?.translation_text ?? "",
        }));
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
