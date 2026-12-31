import { Hono } from "hono";
import { z } from "zod";
import type { Article } from "../../shared/types";
import {
  ADMIN_OFFICIAL_CATEGORY,
  isReservedAdminCategory,
  normalizeArticleRecord,
} from "../../shared/site-settings";
import { type AppEnv, type AuthSession, requireAuthorOrAdmin } from "../lib/auth";
import {
  articleInputSchema,
  createArticleRecord,
  purgeArticlesAndFeedsCache,
  resolveAuthorPersonalCategoryName,
  toggleArticlePublishRecord,
  updateArticleRecord,
} from "../lib/article-service";
import { getCommunityDb } from "../lib/hybrid-db";
import { createArticleTaxonomyItem, listArticleTaxonomies } from "../lib/site-store";

export const authorRoutes = new Hono<AppEnv>();

authorRoutes.use("*", requireAuthorOrAdmin);

function canManageArticle(user: AuthSession, article: Article): boolean {
  if (user.role === "admin") return true;
  if (user.memberId === null) return false;
  return Number(article.author_member_id) === Number(user.memberId);
}

// GET /api/author/articles - List articles owned by this Author (or all for Admin)
authorRoutes.get("/articles", async (c) => {
  const user = c.get("authUser");
  if (!user) {
    return c.json({ error: "Authentication required." }, 401);
  }

  const db = getCommunityDb(c);
  const scope = (c.req.query("scope") ?? "").trim();
  const isAdmin = user.role === "admin";
  const isAllAdmin = isAdmin && scope !== "mine";

  const [articles, taxonomies] = await Promise.all([
    isAllAdmin
      ? db.all<Article>("SELECT * FROM articles ORDER BY updated_at DESC, id DESC")
      : user.memberId !== null
        ? db.all<Article>(
            "SELECT * FROM articles WHERE author_member_id = ? ORDER BY updated_at DESC, id DESC",
            [user.memberId]
          )
        : Promise.resolve([] as Article[]),
    listArticleTaxonomies(db, { includeReservedAdmin: isAdmin }),
  ]);

  const personalCategory = isAdmin
    ? ADMIN_OFFICIAL_CATEGORY
    : resolveAuthorPersonalCategoryName(user.fullName, user.memberId);

  return c.json({
    articles: articles.map((a) => normalizeArticleRecord(a)),
    categories: taxonomies.categories,
    tags: taxonomies.tags,
    author: {
      id: user.memberId,
      full_name: user.fullName,
      email: user.email,
      role: user.role,
      category_name: personalCategory,
    },
  });
});

// POST /api/author/articles - Create a new article as an authorized Author (or Admin)
authorRoutes.post("/articles", async (c) => {
  const user = c.get("authUser");
  if (!user) {
    return c.json({ error: "Authentication required." }, 401);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = articleInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid article input." }, 400);
  }

  const db = getCommunityDb(c);
  const result = await createArticleRecord(c, db, parsed.data, {
    authorMemberId: user.memberId,
    actorRole: user.role,
    memberFullName: user.fullName,
    fallbackAuthorName: user.fullName || "আমিলুস সালিহাত লেখক",
  });

  if (result.status !== 201 || !result.article) {
    return c.json(
      { error: result.error ?? "Failed to create article." },
      result.status === 403 ? 403 : 503
    );
  }
  return c.json({ article: result.article }, 201);
});

// PUT /api/author/articles/:id - Update an Author's own article
authorRoutes.put("/articles/:id", async (c) => {
  const user = c.get("authUser");
  if (!user) {
    return c.json({ error: "Authentication required." }, 401);
  }

  const articleId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return c.json({ error: "Invalid Article ID." }, 400);
  }

  const db = getCommunityDb(c);
  const existing = await db.first<Article>("SELECT * FROM articles WHERE id = ?", [articleId]);
  if (!existing) {
    return c.json({ error: "Article not found." }, 404);
  }
  if (!canManageArticle(user, existing)) {
    return c.json(
      { error: "আপনি শুধুমাত্র নিজের লেখা প্রবন্ধ সম্পাদনা করতে পারবেন। (Forbidden: not your article.)" },
      403
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = articleInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid article input." }, 400);
  }

  const result = await updateArticleRecord(c, db, existing, parsed.data, {
    actorRole: user.role,
    actorMemberId: user.memberId,
    memberFullName: user.fullName,
    fallbackAuthorName: user.fullName,
  });
  if (result.status !== 200 || !result.article) {
    return c.json(
      { error: result.error ?? "Failed to update article." },
      result.status === 403 ? 403 : 503
    );
  }
  return c.json({ article: result.article });
});

// PATCH /api/author/articles/:id/publish - Toggle publish/draft on own article
authorRoutes.patch("/articles/:id/publish", async (c) => {
  const user = c.get("authUser");
  if (!user) {
    return c.json({ error: "Authentication required." }, 401);
  }

  const articleId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return c.json({ error: "Invalid Article ID." }, 400);
  }

  const db = getCommunityDb(c);
  const existing = await db.first<Article>("SELECT * FROM articles WHERE id = ?", [articleId]);
  if (!existing) {
    return c.json({ error: "Article not found." }, 404);
  }
  if (!canManageArticle(user, existing)) {
    return c.json({ error: "Forbidden: you can only publish or unpublish your own articles." }, 403);
  }

  const body = await c.req.json().catch(() => ({}));
  const isPublished = Boolean(body?.is_published);
  const updated = await toggleArticlePublishRecord(c, db, articleId, isPublished);
  if (!updated) {
    return c.json({ error: "Article not found." }, 404);
  }
  return c.json({ article: updated });
});

// DELETE /api/author/articles/:id - Delete own article
authorRoutes.delete("/articles/:id", async (c) => {
  const user = c.get("authUser");
  if (!user) {
    return c.json({ error: "Authentication required." }, 401);
  }

  const articleId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return c.json({ error: "Invalid Article ID." }, 400);
  }

  const db = getCommunityDb(c);
  const existing = await db.first<Article>("SELECT * FROM articles WHERE id = ?", [articleId]);
  if (!existing) {
    return c.json({ error: "Article not found." }, 404);
  }
  if (!canManageArticle(user, existing)) {
    return c.json({ error: "Forbidden: you can only delete your own articles." }, 403);
  }

  await db.run("DELETE FROM articles WHERE id = ?", [articleId]);
  await purgeArticlesAndFeedsCache(c, existing.slug);
  return c.json({ ok: true });
});

// POST /api/author/taxonomies - Allow authorized Authors to create tags or categories while writing
authorRoutes.post("/taxonomies", async (c) => {
  const user = c.get("authUser");
  if (!user) {
    return c.json({ error: "Authentication required." }, 401);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = z
    .object({
      kind: z.enum(["category", "tag"]),
      name: z.string().trim().min(1, "নাম ফাঁকা রাখা যাবে না।").max(80),
    })
    .safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid category or tag." }, 400);
  }

  const isAdmin = user.role === "admin";
  if (!isAdmin && parsed.data.kind === "category" && isReservedAdminCategory(parsed.data.name)) {
    return c.json(
      {
        error: `লেখক হিসেবে "${ADMIN_OFFICIAL_CATEGORY}" ক্যাটাগরি তৈরি বা ব্যবহার করা যাবে না।`,
      },
      403
    );
  }

  const db = getCommunityDb(c);
  const created = await createArticleTaxonomyItem(db, parsed.data.kind, parsed.data.name);
  const taxonomies = await listArticleTaxonomies(db, { includeReservedAdmin: isAdmin });
  return c.json({ ok: true, created, ...taxonomies }, 201);
});
