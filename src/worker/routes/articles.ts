import { Hono } from "hono";
import { z } from "zod";
import type { Article, ArticleComment } from "../../shared/types";
import { buildAutoExcerpt } from "../../shared/post-html";
import type { AppEnv } from "../lib/auth";
import { withEdgeCache } from "../lib/cache";
import {
  isD1QuotaError,
  issueMathChallenge,
  runWithCommentsTable,
  verifyMathChallenge,
} from "../lib/comments";

export const articleRoutes = new Hono<AppEnv>();

const createCommentSchema = z.object({
  author_name: z
    .string()
    .trim()
    .min(2, "আপনার নাম কমপক্ষে ২ অক্ষরের হতে হবে। (Name must be at least 2 characters.)")
    .max(80, "নাম ৮০ অক্ষরের মধ্যে রাখুন।"),
  author_email: z
    .string()
    .trim()
    .max(160)
    .optional()
    .default("")
    .refine((val) => val === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
      message: "সঠিক ইমেইল ঠিকানা লিখুন অথবা ফাঁকা রাখুন। (Enter a valid email or leave blank.)",
    }),
  body: z
    .string()
    .trim()
    .min(3, "মন্তব্য কমপক্ষে ৩ অক্ষরের হতে হবে। (Comment must be at least 3 characters.)")
    .max(2000, "মন্তব্য সর্বোচ্চ ২০০০ অক্ষরের মধ্যে হতে হবে।"),
  challenge_token: z.string().trim().min(10, "যাচাই কোড পাওয়া যায়নি।"),
  challenge_answer: z.union([z.string(), z.number()]),
  website: z.string().optional().default(""),
});

function withAutoExcerpt(article: Article): Article {
  if (article.excerpt?.trim()) return article;
  return { ...article, excerpt: buildAutoExcerpt(article.content) };
}

function setNoStoreHeaders(c: { header: (name: string, val: string) => void }): void {
  c.header("Cache-Control", "no-store, no-cache, must-revalidate, private");
}

// GET /api/articles - List published articles (supports category & query filtering)
articleRoutes.get("/articles", (c) =>
  withEdgeCache(c, 300, async () => {
    const category = (c.req.query("category") ?? "").trim();
    const q = (c.req.query("q") ?? "").trim();
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(c.req.query("limit") ?? "20", 10) || 20)
    );
    const offset = Math.max(0, Number.parseInt(c.req.query("offset") ?? "0", 10) || 0);

    let sql = `
      SELECT id, slug, title, title_bn, excerpt, content, category, cover_image,
             author_name, reading_time_minutes, is_published, published_at, created_at, updated_at
      FROM articles
      WHERE is_published = 1
    `;
    const params: Array<string | number> = [];

    if (category && category !== "all") {
      sql += " AND category = ?";
      params.push(category);
    }

    if (q) {
      const safeToken = q.replace(/[%_]/g, " ").trim().slice(0, 14).trim() || q.slice(0, 14);
      const pattern = `%${safeToken}%`;
      sql += " AND (title LIKE ? OR title_bn LIKE ? OR excerpt LIKE ? OR content LIKE ?)";
      params.push(pattern, pattern, pattern, pattern);
    }

    sql += " ORDER BY COALESCE(published_at, created_at) DESC LIMIT ? OFFSET ?";
    params.push(limit, offset);

    const [articlesRes, categoriesRes] = await Promise.all([
      c.env.DB.prepare(sql).bind(...params).all<Article>(),
      c.env.DB.prepare(
        "SELECT DISTINCT category FROM articles WHERE is_published = 1 ORDER BY category ASC"
      ).all<{ category: string }>(),
    ]);

    return c.json({
      articles: articlesRes.results.map(withAutoExcerpt),
      categories: categoriesRes.results.map((r) => r.category),
    });
  })
);

// GET /api/articles/:slug - Read a single published article (admins may preview unpublished drafts)
articleRoutes.get("/articles/:slug", async (c) => {
  const slug = c.req.param("slug");
  const authUser = c.get("authUser");
  const isAdmin = authUser?.role === "admin";

  const loadArticle = async () => {
    const article = await c.env.DB.prepare(
      `SELECT * FROM articles WHERE slug = ? ${isAdmin ? "" : "AND is_published = 1"} LIMIT 1`
    )
      .bind(slug)
      .first<Article>();

    if (!article) {
      return c.json({ error: "Article not found." }, 404);
    }

    return c.json({ article: withAutoExcerpt(article) });
  };

  if (isAdmin) {
    setNoStoreHeaders(c);
    return loadArticle();
  }
  return withEdgeCache(c, 300, loadArticle);
});

// GET /api/comments/challenge - Issue a stateless signed math puzzle (1..9 + 1..9)
articleRoutes.get("/comments/challenge", async (c) => {
  setNoStoreHeaders(c);
  const challenge = await issueMathChallenge(c.env);
  return c.json({ challenge });
});

// GET /api/articles/:slug/comments - List approved comments + fresh math challenge
articleRoutes.get("/articles/:slug/comments", async (c) => {
  setNoStoreHeaders(c);
  const slug = c.req.param("slug");
  const authUser = c.get("authUser");
  const isAdmin = authUser?.role === "admin";

  const article = await c.env.DB.prepare(
    `SELECT id FROM articles WHERE slug = ? ${isAdmin ? "" : "AND is_published = 1"} LIMIT 1`
  )
    .bind(slug)
    .first<{ id: number }>();

  if (!article) {
    return c.json({ error: "Article not found." }, 404);
  }

  const [comments, challenge] = await Promise.all([
    runWithCommentsTable(c.env.DB, async () => {
      const { results } = await c.env.DB.prepare(
        `SELECT id, article_id, author_name, member_id, body, status, created_at
         FROM article_comments
         WHERE article_id = ? AND status = 'approved'
         ORDER BY created_at DESC, id DESC
         LIMIT 100`
      )
        .bind(article.id)
        .all<ArticleComment>();
      return results;
    }),
    issueMathChallenge(c.env),
  ]);

  return c.json({ comments, challenge });
});

// POST /api/articles/:slug/comments - Verify math challenge & submit visitor comment
articleRoutes.post("/articles/:slug/comments", async (c) => {
  setNoStoreHeaders(c);
  const slug = c.req.param("slug");
  const rawBody = await c.req.json().catch(() => null);
  const parsed = createCommentSchema.safeParse(rawBody);
  if (!parsed.success) {
    const freshChallenge = await issueMathChallenge(c.env);
    return c.json(
      {
        error: parsed.error.issues[0]?.message ?? "মন্তব্যের তথ্য সঠিক নয়।",
        challenge: freshChallenge,
      },
      400
    );
  }

  const d = parsed.data;
  if (d.website.trim()) {
    const freshChallenge = await issueMathChallenge(c.env);
    return c.json(
      {
        error: "স্প্যাম সুরক্ষা যাচাই ব্যর্থ হয়েছে।",
        challenge: freshChallenge,
      },
      400
    );
  }

  const challengeCheck = await verifyMathChallenge(c.env, d.challenge_token, d.challenge_answer);
  if (!challengeCheck.valid) {
    const freshChallenge = await issueMathChallenge(c.env);
    const errorMsg =
      challengeCheck.reason === "expired"
        ? "যোগফল যাচাইয়ের সময় শেষ হয়েছে — অনুগ্রহ করে নতুন যোগফল সমাধান করুন। (Verification expired.)"
        : challengeCheck.reason === "wrong_answer"
          ? "যোগফলটি সঠিক নয় — অনুগ্রহ করে সঠিক উত্তর লিখুন। (Incorrect sum.)"
          : "অবৈধ যাচাই কোড — অনুগ্রহ করে নতুন যোগফল সমাধান করুন। (Invalid verification token.)";
    return c.json({ error: errorMsg, challenge: freshChallenge }, 400);
  }

  const authUser = c.get("authUser");
  const article = await c.env.DB.prepare(
    `SELECT id FROM articles WHERE slug = ? ${authUser?.role === "admin" ? "" : "AND is_published = 1"} LIMIT 1`
  )
    .bind(slug)
    .first<{ id: number }>();

  if (!article) {
    return c.json({ error: "Article not found." }, 404);
  }

  try {
    const inserted = await runWithCommentsTable(c.env.DB, async () => {
      const res = await c.env.DB.prepare(
        `INSERT INTO article_comments (
           article_id, author_name, author_email, member_id, body, status, challenge_nonce
         ) VALUES (?, ?, ?, ?, ?, 'approved', ?)`
      )
        .bind(
          article.id,
          d.author_name,
          d.author_email,
          authUser?.memberId ?? null,
          d.body,
          challengeCheck.nonce
        )
        .run();

      return c.env.DB.prepare(
        `SELECT id, article_id, author_name, member_id, body, status, created_at
         FROM article_comments WHERE id = ?`
      )
        .bind(Number(res.meta.last_row_id))
        .first<ArticleComment>();
    });

    const nextChallenge = await issueMathChallenge(c.env);
    return c.json({ comment: inserted, challenge: nextChallenge }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? "");
    if (/unique\s+constraint|challenge_nonce/i.test(msg)) {
      const freshChallenge = await issueMathChallenge(c.env);
      return c.json(
        {
          error:
            "এই যোগফল কোড ইতিমধ্যে ব্যবহৃত হয়েছে — অনুগ্রহ করে নতুন যোগফল সমাধান করুন। (Verification code already used.)",
          challenge: freshChallenge,
        },
        400
      );
    }
    if (isD1QuotaError(err)) {
      return c.json(
        {
          error:
            "ডাটাবেজের দৈনিক সীমা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে ০৬:০০ (00:00 UTC)-র পর আবার চেষ্টা করুন।",
        },
        503
      );
    }
    throw err;
  }
});
