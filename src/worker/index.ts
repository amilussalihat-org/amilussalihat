import { Hono } from "hono";
import { type AppEnv, attachSessionMiddleware } from "./lib/auth";
import { withEdgeCache } from "./lib/cache";
import { isD1QuotaError } from "./lib/comments";
import { closeRequestHybridDb, getCommunityDb } from "./lib/hybrid-db";
import { loadQuranStats } from "./lib/quran-hydrator";
import { adminRoutes } from "./routes/admin";
import { articleRoutes } from "./routes/articles";
import { communityRoutes } from "./routes/community";
import { quranRoutes } from "./routes/quran";
import { welfareRoutes } from "./routes/welfare";

const app = new Hono<AppEnv>();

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
  withEdgeCache(c, 3600, async () => {
    const communityDb = getCommunityDb(c);
    const [quranStats, dynamicCounts] = await Promise.all([
      loadQuranStats(c.env.DB),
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
        d1: true,
        supabase_postgres: communityDb.isPostgres,
      },
      counts: {
        surahs: quranStats.total_surahs,
        ayahs: quranStats.total_ayahs,
        published_articles: dynamicCounts?.published_articles ?? 0,
        active_funds: dynamicCounts?.active_funds ?? 0,
        social_activities: dynamicCounts?.social_activities ?? 0,
      },
    });
  })
);

// Register API route groups
app.route("/api", quranRoutes);
app.route("/api", articleRoutes);
app.route("/api", communityRoutes);
app.route("/api", welfareRoutes);
app.route("/api/admin", adminRoutes);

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
    return c.json(
      {
        error:
          "ডাটাবেজের দৈনিক সীমা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে ০৬:০০ (00:00 UTC)-র পর আবার চেষ্টা করুন।",
      },
      503
    );
  }
  return c.json({ error: "Internal server error" }, 500);
});

export default app satisfies ExportedHandler<Env>;
