import { Hono } from "hono";
import { z } from "zod";
import type { Article, ArticleComment, AuthorDirectoryEntry } from "../../shared/types";
import { buildAutoExcerpt } from "../../shared/post-html";
import {
  normalizeArticleRecord,
  parseArticleCategories,
  parseArticleTags,
} from "../../shared/site-settings";
import {
  type AppEnv,
  isEditorialRole,
  resolveActiveMemberProfile,
} from "../lib/auth";
import { withEdgeCache } from "../lib/cache";
import { getCommunityDb } from "../lib/hybrid-db";
import {
  ensureLegacyAuthorCategoriesCleaned,
  runWithArticleCategoriesSchema,
} from "../lib/site-store";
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
  const normalized = normalizeArticleRecord(article);
  if (normalized.excerpt?.trim()) return normalized;
  return { ...normalized, excerpt: buildAutoExcerpt(normalized.content) };
}

function setNoStoreHeaders(c: { header: (name: string, val: string) => void }): void {
  c.header("Cache-Control", "no-store, no-cache, must-revalidate, private");
}

// GET /api/articles - List published articles (supports category, tag & query filtering)
articleRoutes.get("/articles", (c) =>
  withEdgeCache(c, 3600, async () => {
    const category = (c.req.query("category") ?? "").trim();
    const tag = (c.req.query("tag") ?? "").trim();
    const q = (c.req.query("q") ?? "").trim();
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(c.req.query("limit") ?? "20", 10) || 20)
    );
    const offset = Math.max(0, Number.parseInt(c.req.query("offset") ?? "0", 10) || 0);

    let sql = `
      SELECT id, slug, title, title_bn, excerpt, content, category, COALESCE(categories, '[]') AS categories,
             COALESCE(tags, '[]') AS tags,
             cover_image, COALESCE(video_url, '') AS video_url, author_name, author_member_id,
             reading_time_minutes, is_published, published_at, created_at, updated_at
      FROM articles
      WHERE is_published = 1
    `;
    const params: Array<string | number> = [];
    const db = getCommunityDb(c);
    await ensureLegacyAuthorCategoriesCleaned(db);
    const authorNameFilter = (c.req.query("author") ?? "").trim();

    if (category && category !== "all") {
      const safeCatLike = category
        .replace(/[%_"]/g, " ")
        .trim()
        .slice(0, 12)
        .replace(/[\uD800-\uDBFF]$/, "")
        .trim();
      if (safeCatLike) {
        sql += ` AND (lower(category) = lower(?) OR COALESCE(categories, '[]') ${db.ilike} ?)`;
        params.push(category, `%${safeCatLike}%`);
      } else {
        sql += " AND lower(category) = lower(?)";
        params.push(category);
      }
    }

    if (authorNameFilter) {
      sql += ` AND lower(author_name) = lower(?)`;
      params.push(authorNameFilter);
    }

    if (tag && tag !== "all") {
      const safeTagLike = tag
        .replace(/[%_"]/g, " ")
        .trim()
        .slice(0, 12)
        .replace(/[\uD800-\uDBFF]$/, "")
        .trim();
      if (safeTagLike) {
        sql += ` AND COALESCE(tags, '[]') ${db.ilike} ?`;
        params.push(`%${safeTagLike}%`);
      }
    }

    if (q) {
      const safeToken = q.replace(/[%_]/g, " ").trim().slice(0, 14).trim() || q.slice(0, 14);
      const pattern = `%${safeToken}%`;
      sql += ` AND (title ${db.ilike} ? OR title_bn ${db.ilike} ? OR excerpt ${db.ilike} ? OR content ${db.ilike} ? OR COALESCE(tags, '[]') ${db.ilike} ?)`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }

    sql += " ORDER BY COALESCE(published_at, created_at) DESC LIMIT ? OFFSET ?";
    params.push(limit, offset);

    const [articlesList, publishedTaxonomyRows] = await runWithArticleCategoriesSchema(db, () =>
      Promise.all([
        db.all<Article>(sql, params),
        db.all<{ category: string; categories?: string; tags: string }>(
          "SELECT category, COALESCE(categories, '[]') AS categories, COALESCE(tags, '[]') AS tags FROM articles WHERE is_published = 1"
        ),
      ])
    );

    const filteredArticles = articlesList.filter((item) => {
      if (category && category !== "all") {
        const cats = parseArticleCategories(item.categories, item.category);
        if (!cats.some((cItem) => cItem.toLowerCase() === category.toLowerCase())) {
          return false;
        }
      }
      if (tag && tag !== "all") {
        if (!parseArticleTags(item.tags).some((tg) => tg.toLowerCase() === tag.toLowerCase())) {
          return false;
        }
      }
      return true;
    });

    const categorySet = new Map<string, string>();
    const categoryCounts: Record<string, number> = {};
    const tagSet = new Map<string, string>();
    const tagCounts: Record<string, number> = {};
    for (const row of publishedTaxonomyRows) {
      for (const cleanCat of parseArticleCategories(row.categories, row.category)) {
        const catKey = cleanCat.toLowerCase();
        if (!categorySet.has(catKey)) categorySet.set(catKey, cleanCat);
        const canonicalCat = categorySet.get(catKey) ?? cleanCat;
        categoryCounts[canonicalCat] = (categoryCounts[canonicalCat] ?? 0) + 1;
      }
      for (const tg of parseArticleTags(row.tags)) {
        const key = tg.toLowerCase();
        if (!tagSet.has(key)) tagSet.set(key, tg);
        const canonicalTag = tagSet.get(key) ?? tg;
        tagCounts[canonicalTag] = (tagCounts[canonicalTag] ?? 0) + 1;
      }
    }

    return c.json({
      articles: filteredArticles.map(withAutoExcerpt),
      categories: Array.from(categorySet.values()).sort((a, b) => a.localeCompare(b)),
      categoryCounts,
      totalArticlesCount: publishedTaxonomyRows.length,
      tags: Array.from(tagSet.values()).sort((a, b) => a.localeCompare(b)),
      tagCounts,
    });
  })
);

// GET /api/authors - Public directory of published writers & contributors
articleRoutes.get("/authors", (c) =>
  withEdgeCache(c, 3600, async () => {
    const db = getCommunityDb(c);
    const authors = await db
      .all<AuthorDirectoryEntry>(
        `SELECT a.author_member_id AS author_member_id,
                a.author_name AS author_name,
                COALESCE(MAX(m.bio), '') AS bio,
                COALESCE(MAX(m.avatar_url), '') AS avatar_url,
                COUNT(*) AS article_count,
                MAX(COALESCE(a.published_at, a.created_at)) AS latest_published_at
         FROM articles a
         LEFT JOIN members m ON m.id = a.author_member_id
         WHERE a.is_published = 1
         GROUP BY a.author_member_id, a.author_name
         ORDER BY article_count DESC, latest_published_at DESC
         LIMIT 50`
      )
      .catch(() =>
        db.all<AuthorDirectoryEntry>(
          `SELECT NULL AS author_member_id,
                  author_name AS author_name,
                  '' AS bio,
                  '' AS avatar_url,
                  COUNT(*) AS article_count,
                  MAX(COALESCE(published_at, created_at)) AS latest_published_at
           FROM articles
           WHERE is_published = 1
           GROUP BY author_name
           ORDER BY article_count DESC, latest_published_at DESC
           LIMIT 50`
        )
      );
    return c.json({ authors });
  })
);

// GET /api/articles/:slug - Read a single published article (admins and active authors may preview their own drafts)
articleRoutes.get("/articles/:slug", async (c) => {
  const slug = c.req.param("slug");
  const authUser = c.get("authUser");

  const loadArticle = async () => {
    const db = getCommunityDb(c);
    const article = await db.first<Article>("SELECT * FROM articles WHERE slug = ? LIMIT 1", [
      slug,
    ]);

    if (!article) {
      return c.json({ error: "Article not found." }, 404);
    }

    let canViewDraft = article.is_published === 1;
    if (!canViewDraft && authUser) {
      let effectiveRole = authUser.role;
      let effectiveMemberId = authUser.memberId;
      if (!isEditorialRole(effectiveRole)) {
        const resolved = await resolveActiveMemberProfile(db, authUser);
        if (!resolved.revoked && resolved.user) {
          effectiveRole = resolved.user.role;
          effectiveMemberId = resolved.user.id;
        }
      }
      canViewDraft =
        effectiveRole === "admin" ||
        (effectiveRole === "author" &&
          effectiveMemberId !== null &&
          article.author_member_id !== undefined &&
          article.author_member_id !== null &&
          Number(article.author_member_id) === Number(effectiveMemberId));
    }

    if (!canViewDraft) {
      return c.json({ error: "Article not found." }, 404);
    }

    return c.json({ article: withAutoExcerpt(article) });
  };

  if (authUser) {
    setNoStoreHeaders(c);
    return loadArticle();
  }
  return withEdgeCache(c, 3600, loadArticle);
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

  const db = getCommunityDb(c);
  const article = await db.first<{ id: number; is_published: number; author_member_id?: number | null }>(
    "SELECT id, is_published, author_member_id FROM articles WHERE slug = ? LIMIT 1",
    [slug]
  );

  if (
    !article ||
    (article.is_published !== 1 &&
      !isAdmin &&
      !(
        authUser?.memberId !== null &&
        article.author_member_id !== undefined &&
        article.author_member_id !== null &&
        Number(article.author_member_id) === Number(authUser?.memberId)
      ))
  ) {
    return c.json({ error: "Article not found." }, 404);
  }

  const [comments, challenge] = await Promise.all([
    runWithCommentsTable(db, () =>
      db.all<ArticleComment>(
        `SELECT id, article_id, author_name, member_id, body, status, created_at
         FROM article_comments
         WHERE article_id = ? AND status = 'approved'
         ORDER BY created_at DESC, id DESC
         LIMIT 100`,
        [article.id]
      )
    ),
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

  const db = getCommunityDb(c);
  const authUser = c.get("authUser");
  const article = await db.first<{ id: number }>(
    `SELECT id FROM articles WHERE slug = ? ${authUser?.role === "admin" ? "" : "AND is_published = 1"} LIMIT 1`,
    [slug]
  );

  if (!article) {
    return c.json({ error: "Article not found." }, 404);
  }

  try {
    const inserted = await runWithCommentsTable(db, async () => {
      const newId = await db.insertReturningId(
        `INSERT INTO article_comments (
           article_id, author_name, author_email, member_id, body, status, challenge_nonce, created_at
         ) VALUES (?, ?, ?, ?, ?, 'approved', ?, ?)`,
        [
          article.id,
          d.author_name,
          d.author_email,
          authUser?.memberId ?? null,
          d.body,
          challengeCheck.nonce,
          db.now(),
        ]
      );

      return db.first<ArticleComment>(
        `SELECT id, article_id, author_name, member_id, body, status, created_at
         FROM article_comments WHERE id = ?`,
        [newId]
      );
    });

    const nextChallenge = await issueMathChallenge(c.env);
    return c.json({ comment: inserted, challenge: nextChallenge }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? "");
    if (/unique\s+constraint|duplicate\s+key|challenge_nonce|23505/i.test(msg)) {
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
