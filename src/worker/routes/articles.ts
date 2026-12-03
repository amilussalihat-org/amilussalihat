import { Hono } from "hono";
import type { Article } from "../../shared/types";
import { buildAutoExcerpt } from "../../shared/post-html";
import type { AppEnv } from "../lib/auth";

export const articleRoutes = new Hono<AppEnv>();

function withAutoExcerpt(article: Article): Article {
  if (article.excerpt?.trim()) return article;
  return { ...article, excerpt: buildAutoExcerpt(article.content) };
}

// GET /api/articles - List published articles (supports category & query filtering)
articleRoutes.get("/articles", async (c) => {
  const category = (c.req.query("category") ?? "").trim();
  const q = (c.req.query("q") ?? "").trim();
  const limit = Math.min(50, Math.max(1, Number.parseInt(c.req.query("limit") ?? "20", 10) || 20));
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
    const pattern = `%${q}%`;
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
});

// GET /api/articles/:slug - Read a single published article (admins may preview unpublished drafts)
articleRoutes.get("/articles/:slug", async (c) => {
  const slug = c.req.param("slug");
  const authUser = c.get("authUser");
  const isAdmin = authUser?.role === "admin";

  const article = await c.env.DB.prepare(
    `SELECT * FROM articles WHERE slug = ? ${isAdmin ? "" : "AND is_published = 1"} LIMIT 1`
  )
    .bind(slug)
    .first<Article>();

  if (!article) {
    return c.json({ error: "Article not found." }, 404);
  }

  return c.json({ article: withAutoExcerpt(article) });
});
