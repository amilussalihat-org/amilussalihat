import type { Context } from "hono";
import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";
import { withEdgeCache } from "../lib/cache";
import { getCommunityDb } from "../lib/hybrid-db";
import { getStaticSurahIndex } from "../lib/quran-overlay-hybrid";

export const sitemapRoutes = new Hono<AppEnv>();

const SITEMAP_CACHE_TTL_SECONDS = 21600; // 6 hours Edge & Isolate cache

interface SitemapUrlEntry {
  loc: string;
  lastmod?: string;
  changefreq: "daily" | "weekly" | "monthly";
  priority: string;
}

interface SurahCountRow {
  surah_number: number;
  ayah_count: number;
  updated_at?: string;
}

function getCanonicalBaseUrl(c: Context<AppEnv>): string {
  const configured = (c.env.APP_URL || "https://www.amilussalihat.org").trim();
  return configured.replace(/\/+$/, "");
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toIsoDateOnly(raw?: string | null, fallback = todayUtcDate()): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return fallback;
  const isoCandidate = /^\d{4}-\d{2}-\d{2}/.test(trimmed)
    ? trimmed.slice(0, 10)
    : trimmed;
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoCandidate)) {
    return isoCandidate;
  }
  const ms = Date.parse(trimmed);
  return Number.isNaN(ms) ? fallback : new Date(ms).toISOString().slice(0, 10);
}

function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function xmlResponse(xml: string): Response {
  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
    },
  });
}

function renderUrlsetXml(entries: SitemapUrlEntry[]): string {
  const lines = new Array<string>(entries.length + 2);
  lines[0] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const lastmodXml = e.lastmod ? `\n    <lastmod>${escapeXml(e.lastmod)}</lastmod>` : "";
    lines[i + 1] =
      `  <url>\n    <loc>${escapeXml(e.loc)}</loc>${lastmodXml}\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`;
  }
  lines[entries.length + 1] = "</urlset>\n";
  return lines.join("\n");
}

async function loadSurahCounts(c: Context<AppEnv>): Promise<SurahCountRow[]> {
  const staticSurahs = await getStaticSurahIndex(c);
  if (staticSurahs && staticSurahs.length > 0) {
    return staticSurahs.map((s) => ({
      surah_number: s.surah_number,
      ayah_count: s.ayah_count,
      updated_at: s.updated_at,
    }));
  }

  const { results } = await c.env.DB.prepare(
    "SELECT surah_number, ayah_count, updated_at FROM surahs ORDER BY surah_number ASC"
  ).all<SurahCountRow>();
  return results;
}

async function renderAyahShardSitemap(
  c: Context<AppEnv>,
  minSurah: number,
  maxSurah: number
): Promise<Response> {
  const baseUrl = getCanonicalBaseUrl(c);
  const surahs = await loadSurahCounts(c);
  const today = todayUtcDate();
  const entries: SitemapUrlEntry[] = [];

  for (const s of surahs) {
    if (s.surah_number < minSurah || s.surah_number > maxSurah) continue;
    const lastmod = toIsoDateOnly(s.updated_at, today);
    const total = Math.max(0, s.ayah_count || 0);
    for (let ayah = 1; ayah <= total; ayah++) {
      entries.push({
        loc: `${baseUrl}/surah/${s.surah_number}?ayah=${ayah}`,
        lastmod,
        changefreq: "monthly",
        priority: "0.7",
      });
    }
  }

  return xmlResponse(renderUrlsetXml(entries));
}

// GET /sitemap.xml - Root Sitemap Index referencing main and sharded Ayah sitemaps
sitemapRoutes.get("/sitemap.xml", (c) =>
  withEdgeCache(
    c,
    SITEMAP_CACHE_TTL_SECONDS,
    async () => {
      const baseUrl = getCanonicalBaseUrl(c);
      const today = todayUtcDate();
      const sitemaps = [
        `${baseUrl}/sitemap-main.xml`,
        `${baseUrl}/sitemap-ayahs-1.xml`,
        `${baseUrl}/sitemap-ayahs-2.xml`,
      ];
      const body = sitemaps
        .map(
          (loc) =>
            `  <sitemap>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${today}</lastmod>\n  </sitemap>`
        )
        .join("\n");

      return xmlResponse(
        `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`
      );
    },
    { browserMaxAge: 300 }
  )
);

// GET /sitemap-main.xml - Core pages, all 114 Surahs, published Articles & active Donation Funds
sitemapRoutes.get("/sitemap-main.xml", (c) =>
  withEdgeCache(
    c,
    SITEMAP_CACHE_TTL_SECONDS,
    async () => {
      const baseUrl = getCanonicalBaseUrl(c);
      const today = todayUtcDate();
      const communityDb = getCommunityDb(c);

      const [surahs, articles, funds, customPages] = await Promise.all([
        loadSurahCounts(c),
        communityDb
          .all<{
            slug: string;
            updated_at: string | null;
            published_at: string | null;
            created_at: string | null;
          }>(
            `SELECT slug, updated_at, published_at, created_at
             FROM articles
             WHERE is_published = 1
             ORDER BY COALESCE(published_at, created_at) DESC
             LIMIT 2000`
          )
          .catch(() => []),
        communityDb
          .all<{
            slug: string;
            updated_at: string | null;
            created_at: string | null;
          }>(
            `SELECT slug, updated_at, created_at
             FROM donation_funds
             WHERE is_active = 1
             ORDER BY sort_order ASC, id ASC
             LIMIT 500`
          )
          .catch(() => []),
        communityDb
          .all<{
            slug: string;
            updated_at: string | null;
            created_at: string | null;
          }>(
            `SELECT slug, updated_at, created_at
             FROM custom_pages
             WHERE is_published = 1
             ORDER BY sort_order ASC, id ASC
             LIMIT 500`
          )
          .catch(() => []),
      ]);

      const entries: SitemapUrlEntry[] = [
        { loc: `${baseUrl}/`, lastmod: today, changefreq: "daily", priority: "1.0" },
        { loc: `${baseUrl}/quran`, lastmod: today, changefreq: "weekly", priority: "0.95" },
        { loc: `${baseUrl}/articles`, lastmod: today, changefreq: "daily", priority: "0.95" },
        { loc: `${baseUrl}/activities`, lastmod: today, changefreq: "weekly", priority: "0.9" },
        { loc: `${baseUrl}/donate`, lastmod: today, changefreq: "weekly", priority: "0.9" },
        { loc: `${baseUrl}/get-involved`, lastmod: today, changefreq: "monthly", priority: "0.85" },
      ];

      for (const s of surahs) {
        entries.push({
          loc: `${baseUrl}/surah/${s.surah_number}`,
          lastmod: toIsoDateOnly(s.updated_at, today),
          changefreq: "weekly",
          priority: "0.9",
        });
      }

      for (const art of articles) {
        if (!art.slug) continue;
        entries.push({
          loc: `${baseUrl}/articles/${encodeURIComponent(art.slug)}`,
          lastmod: toIsoDateOnly(art.updated_at || art.published_at || art.created_at, today),
          changefreq: "weekly",
          priority: "0.85",
        });
      }

      for (const fund of funds) {
        if (!fund.slug) continue;
        entries.push({
          loc: `${baseUrl}/donate/${encodeURIComponent(fund.slug)}`,
          lastmod: toIsoDateOnly(fund.updated_at || fund.created_at, today),
          changefreq: "weekly",
          priority: "0.8",
        });
      }

      for (const page of customPages) {
        if (!page.slug) continue;
        entries.push({
          loc: `${baseUrl}/p/${encodeURIComponent(page.slug)}`,
          lastmod: toIsoDateOnly(page.updated_at || page.created_at, today),
          changefreq: "monthly",
          priority: "0.8",
        });
      }

      return xmlResponse(renderUrlsetXml(entries));
    },
    { browserMaxAge: 300 }
  )
);

// GET /sitemap-ayahs-1.xml - Surahs 1-30 Ayah permalinks
sitemapRoutes.get("/sitemap-ayahs-1.xml", (c) =>
  withEdgeCache(c, SITEMAP_CACHE_TTL_SECONDS, () => renderAyahShardSitemap(c, 1, 30), {
    browserMaxAge: 3600,
  })
);

// GET /sitemap-ayahs-2.xml - Surahs 31-114 Ayah permalinks
sitemapRoutes.get("/sitemap-ayahs-2.xml", (c) =>
  withEdgeCache(c, SITEMAP_CACHE_TTL_SECONDS, () => renderAyahShardSitemap(c, 31, 114), {
    browserMaxAge: 3600,
  })
);
