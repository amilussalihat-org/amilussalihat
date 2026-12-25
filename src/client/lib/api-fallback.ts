import type {
  Article,
  DonationFund,
  SocialActivity,
  Surah,
  TranslationSource,
} from "../../shared/types";
import { DEFAULT_SOCIAL_LINKS } from "../../shared/site-settings";
import { matchesSurahSearch, matchesTextOrNormalizedArabic } from "../../shared/arabic-normalize";
import {
  getPreviewBucketForSurah,
  type StaticAyahPreviewMap,
  type StaticSurahBundle,
} from "../../shared/quran-overlay";
import { fetchStaticJson } from "./api";

interface SiteFallbackBundle {
  articles: Article[];
  categories: string[];
  funds: DonationFund[];
  total_raised: number;
  activities: SocialActivity[];
  stats: Record<string, number>;
}

export async function resolveStaticFallbackFor503(input: string): Promise<unknown | undefined> {
  try {
    const u = new URL(input, typeof window !== "undefined" ? window.location.origin : "https://local");
    const path = u.pathname;

    if (path === "/api/surahs") {
      const data = await fetchStaticJson<{ surahs: Surah[] }>("/data/surahs/index.json");
      const rawQ = (u.searchParams.get("q") ?? "").trim();
      const place = (u.searchParams.get("place") ?? "").trim().toLowerCase();
      const filtered = data.surahs.filter((s) => {
        if ((place === "makkah" || place === "madinah") && s.revelation_place !== place) {
          return false;
        }
        return matchesSurahSearch(s, rawQ);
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
          matchesTextOrNormalizedArabic(a.title, q) ||
          matchesTextOrNormalizedArabic(a.title_bn, q) ||
          matchesTextOrNormalizedArabic(a.excerpt, q) ||
          matchesTextOrNormalizedArabic(a.content, q)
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

    if (path === "/api/home") {
      const fallback = await fetchStaticJson<SiteFallbackBundle>("/data/site-fallback.json");
      return {
        funds: fallback.funds,
        total_raised: fallback.total_raised,
        activities: fallback.activities.filter((a) => a.is_featured === 1),
        articles: fallback.articles.slice(0, 3),
        socialLinks: DEFAULT_SOCIAL_LINKS,
        pageCopy: {},
      };
    }

    if (path === "/api/site-settings/public") {
      return { socialLinks: DEFAULT_SOCIAL_LINKS, pageCopy: {} };
    }

    if (path === "/api/site-settings/page-copy") {
      return { pageCopy: {} };
    }

    if (path === "/api/site-settings/social-links") {
      return { socialLinks: DEFAULT_SOCIAL_LINKS };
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
        .filter((s) => matchesSurahSearch(s, q))
        .slice(0, 12);
      const articles = fallback.articles
        .filter(
          (a) =>
            matchesTextOrNormalizedArabic(a.title, q) ||
            matchesTextOrNormalizedArabic(a.title_bn, q) ||
            matchesTextOrNormalizedArabic(a.excerpt, q) ||
            matchesTextOrNormalizedArabic(a.content, q)
        )
        .slice(0, 10);
      return { surahs, ayahs: [], articles };
    }
  } catch {
    // Ignore fallback errors
  }
  return undefined;
}
