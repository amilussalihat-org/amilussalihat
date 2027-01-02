import { Hono } from "hono";
import { SECURITY_HEADERS } from "../shared/security-headers";
import { type AppEnv, attachSessionMiddleware } from "./lib/auth";
import { withEdgeCache } from "./lib/cache";
import { isD1QuotaError } from "./lib/comments";
import { closeRequestHybridDb, getCommunityDb, isHybridPostgresEnabled } from "./lib/hybrid-db";
import { hybridLoadQuranStats } from "./lib/quran-overlay-hybrid";
import { adminRoutes } from "./routes/admin";
import { articleRoutes } from "./routes/articles";
import { authRoutes } from "./routes/auth";
import { authorRoutes } from "./routes/author";
import { communityRoutes } from "./routes/community";
import { pageRoutes } from "./routes/pages";
import { quranRoutes } from "./routes/quran";
import { sitemapRoutes } from "./routes/sitemap";
import { welfareRoutes } from "./routes/welfare";

const app = new Hono<AppEnv>();

const CANONICAL_HOST = "www.amilussalihat.org";
const APEX_HOST = "amilussalihat.org";

export function resolveCanonicalRedirectUrl(
  rawUrl: string,
  forwardedProto?: string | null
): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const effectiveProto = (forwardedProto ?? url.protocol.replace(/:$/, "")).toLowerCase();

  if (hostname === APEX_HOST) {
    url.protocol = "https:";
    url.hostname = CANONICAL_HOST;
    return url.toString();
  }
  if (hostname === CANONICAL_HOST && effectiveProto !== "https") {
    url.protocol = "https:";
    return url.toString();
  }
  return null;
}

function applySecurityHeadersToResponse(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(key)) {
      headers.set(key, value);
    }
  }
  const isNullBodyStatus = res.status === 204 || res.status === 205 || res.status === 304;
  return new Response(isNullBodyStatus ? null : res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

// Enforce canonical https://www.amilussalihat.org URL & apply security hardening headers
app.use("*", async (c, next) => {
  const redirectTarget = resolveCanonicalRedirectUrl(
    c.req.url,
    c.req.header("x-forwarded-proto")
  );
  if (redirectTarget) {
    const status = c.req.method === "GET" || c.req.method === "HEAD" ? 301 : 308;
    return new Response(null, {
      status,
      headers: {
        Location: redirectTarget,
        "Cache-Control": "private, max-age=300",
        Vary: "Host, X-Forwarded-Proto",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  await next();
  if (c.res) {
    c.res = applySecurityHeadersToResponse(c.res);
  }
});

// Structured JSON logging & request-scoped Hyperdrive cleanup middleware
app.use("/api/*", async (c, next) => {
  const startedAt = Date.now();
  try {
    await next();
  } finally {
    await closeRequestHybridDb(c);
    console.log(
      JSON.stringify({
        level: "info",
        message: "api request",
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        durationMs: Date.now() - startedAt,
      })
    );
  }
});

// Attach authenticated session (if valid HttpOnly cookie exists)
app.use("/api/*", attachSessionMiddleware);

// Health & diagnostics endpoint
app.get("/api/health", (c) =>
  withEdgeCache(
    c,
    21600,
    async () => {
      const communityDb = getCommunityDb(c);
      const [quranStats, dynamicCounts] = await Promise.all([
        hybridLoadQuranStats(c).catch(() => ({
          total_surahs: 114,
          loaded_surahs: 114,
          total_ayahs: 6236,
          total_translations: 62360,
          total_words: 77429,
        })),
        communityDb.first<{
          published_articles: number;
          active_funds: number;
          social_activities: number;
        }>(
          `SELECT
             (SELECT COUNT(*) FROM articles WHERE is_published = 1) AS published_articles,
             (SELECT COUNT(*) FROM donation_funds WHERE is_active = 1) AS active_funds,
             (SELECT COUNT(*) FROM social_activities) AS social_activities`
        ),
      ]);

      return c.json({
        ok: true,
        app: c.env.APP_NAME,
        database: "connected",
        hybrid: {
          primary: communityDb.isPostgres ? "supabase_postgres" : "d1",
          secondary: "d1",
          d1: true,
          supabase_postgres: communityDb.isPostgres,
          failover_active: isHybridPostgresEnabled(c.env) && !communityDb.isPostgres,
        },
        counts: {
          surahs: quranStats.total_surahs,
          ayahs: quranStats.total_ayahs,
          published_articles: dynamicCounts?.published_articles ?? 0,
          active_funds: dynamicCounts?.active_funds ?? 0,
          social_activities: dynamicCounts?.social_activities ?? 0,
        },
      });
    },
    { browserMaxAge: 120 }
  )
);

// Register API and XML sitemap routes
app.route("/", sitemapRoutes);
app.route("/api", quranRoutes);
app.route("/api", articleRoutes);
app.route("/api", authRoutes);
app.route("/api", communityRoutes);
app.route("/api", pageRoutes);
app.route("/api", welfareRoutes);
app.route("/api/author", authorRoutes);
app.route("/api/admin", adminRoutes);

function isExpectedAssetMime(pathLower: string, contentTypeLower: string): boolean {
  if (contentTypeLower.includes("text/html")) return false;
  if (pathLower.endsWith(".js") || pathLower.endsWith(".mjs")) {
    return contentTypeLower.includes("javascript") || contentTypeLower.includes("ecmascript");
  }
  if (pathLower.endsWith(".css")) {
    return contentTypeLower.includes("text/css");
  }
  if (pathLower.endsWith(".json")) {
    return contentTypeLower.includes("json");
  }
  return true;
}

function uncachedAssetNotFound(status = 404): Response {
  return new Response("Not Found", {
    status: status >= 400 ? status : 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "CDN-Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// Guard static bundles/fonts/JSON against SPA HTML fallbacks ever getting cached as immutable JS/CSS
app.on(["GET", "HEAD"], ["/assets/*", "/fonts/*", "/data/*"], async (c) => {
  const assets = c.env.ASSETS;
  if (!assets) {
    return uncachedAssetNotFound(404);
  }
  const assetRes = await assets.fetch(c.req.raw);
  if (assetRes.status === 304) {
    return assetRes;
  }
  const contentType = (assetRes.headers.get("content-type") ?? "").toLowerCase();
  const pathLower = c.req.path.toLowerCase();
  if (assetRes.status >= 400 || !isExpectedAssetMime(pathLower, contentType)) {
    await assetRes.body?.cancel();
    return uncachedAssetNotFound(assetRes.status);
  }
  const headers = new Headers(assetRes.headers);
  headers.set(
    "Cache-Control",
    pathLower.startsWith("/data/")
      ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400"
      : "public, max-age=31536000, immutable"
  );
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(assetRes.body, {
    status: assetRes.status,
    statusText: assetRes.statusText,
    headers,
  });
});

// Serve remaining static assets and SPA routes via ASSETS binding (when Worker runs first)
app.on(["GET", "HEAD"], "*", async (c) => {
  if (c.req.path.startsWith("/api/")) {
    return c.json({ error: "API endpoint not found." }, 404);
  }
  const assets = c.env.ASSETS;
  if (!assets) {
    return c.text("Not Found", 404);
  }
  const assetRes = await assets.fetch(c.req.raw);
  if (assetRes.status === 304) {
    return assetRes;
  }
  const pathLower = c.req.path.toLowerCase();
  const hasVersionParam = new URL(c.req.url).searchParams.has("v");
  const headers = new Headers(assetRes.headers);
  if (pathLower === "/sw.js") {
    headers.set("Cache-Control", "no-cache, no-store, must-revalidate");
  } else if (pathLower === "/logo-96.webp") {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else if (
    /^\/(?:favicon(?:-16x16|-32x32)?\.(?:ico|png)|apple-touch-icon\.png|icon-(?:192|512)\.png|logo(?:-card)?\.jpg|site\.webmanifest)$/.test(
      pathLower
    )
  ) {
    headers.set(
      "Cache-Control",
      hasVersionParam
        ? "public, max-age=31536000, immutable"
        : "public, max-age=86400, stale-while-revalidate=604800"
    );
  }
  return new Response(c.req.method === "HEAD" ? null : assetRes.body, {
    status: assetRes.status,
    statusText: assetRes.statusText,
    headers,
  });
});

app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) {
    return c.json({ error: "API endpoint not found." }, 404);
  }
  return c.text("Not Found", 404);
});

app.onError((err, c) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(
    JSON.stringify({
      level: "error",
      message: "unhandled worker error",
      path: c.req.path,
      method: c.req.method,
      error: message,
    })
  );
  if (isD1QuotaError(err)) {
    return applySecurityHeadersToResponse(
      c.json(
        {
          error:
            "ডাটাবেজের দৈনিক সীমা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে ০৬:০০ (00:00 UTC)-র পর আবার চেষ্টা করুন।",
        },
        503
      )
    );
  }
  return applySecurityHeadersToResponse(c.json({ error: "Internal server error" }, 500));
});

export default app satisfies ExportedHandler<Env>;
