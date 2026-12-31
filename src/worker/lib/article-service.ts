import type { Context } from "hono";
import { z } from "zod";
import type { Article, MemberRole } from "../../shared/types";
import {
  buildAutoExcerpt,
  looksLikeHtml,
  normalizePostImageSrc,
  parseYouTubeUrl,
  sanitizePostHtml,
  stripHtmlToText,
} from "../../shared/post-html";
import {
  ADMIN_OFFICIAL_CATEGORY,
  isReservedAdminCategory,
  normalizeArticleRecord,
  normalizeCategoryName,
  parseArticleCategories,
  parseArticleTags,
  serializeArticleCategories,
  serializeArticleTags,
} from "../../shared/site-settings";
import type { AppEnv } from "./auth";
import { purgeEdgeCache } from "./cache";
import { isD1QuotaError } from "./comments";
import {
  type HybridDb,
  isHybridPostgresEnabled,
  isPgCircuitOpen,
  openHyperdrivePostgresDirect,
} from "./hybrid-db";
import { runWithArticleCategoriesSchema, upsertArticleTaxonomies } from "./site-store";
import { warmArticleTranslations } from "./translator";

export const DEFAULT_EDITORIAL_AUTHOR = "আমিলুস সালিহাত সম্পাদকীয়";

export function resolveAuthorPersonalCategoryName(
  rawFullName: string,
  memberId?: number | null
): string {
  const clean = normalizeCategoryName(rawFullName);
  if (clean && !isReservedAdminCategory(clean)) {
    return clean;
  }
  return memberId ? `লেখক #${memberId}` : "";
}

export function resolveArticleCategoriesForActor(opts: {
  actorRole: MemberRole;
  memberId: number | null;
  memberFullName?: string;
  authorName?: string;
  inputCategory?: string;
  inputCategories?: unknown;
  existingArticle?: Article | null;
}):
  | { ok: true; primaryCategory: string; categories: string[] }
  | { ok: false; error: string } {
  const submittedPrimary = normalizeCategoryName(opts.inputCategory);
  const submittedList = parseArticleCategories(opts.inputCategories, submittedPrimary);

  if (opts.actorRole !== "admin") {
    if (submittedList.some((cat) => isReservedAdminCategory(cat))) {
      return {
        ok: false,
        error: `লেখক হিসেবে "${ADMIN_OFFICIAL_CATEGORY}" ক্যাটাগরিতে পোস্ট করা যাবে না। এটি শুধুমাত্র অ্যাডমিনের জন্য সংরক্ষিত।`,
      };
    }
    const authorCategory = resolveAuthorPersonalCategoryName(
      opts.memberFullName || opts.authorName || "",
      opts.memberId
    );
    const merged = parseArticleCategories([
      ...submittedList,
      ...(authorCategory ? [authorCategory] : []),
    ]);
    const primaryCategory =
      submittedPrimary || merged[0] || authorCategory || "Quranic Reflections";
    const categories = parseArticleCategories(merged, primaryCategory);
    return {
      ok: true,
      primaryCategory,
      categories: categories.length > 0 ? categories : [primaryCategory],
    };
  }

  const isAdminOwnedArticle =
    !opts.existingArticle ||
    opts.existingArticle.author_member_id == null ||
    (opts.memberId !== null &&
      Number(opts.existingArticle.author_member_id) === Number(opts.memberId));

  const combined = isAdminOwnedArticle
    ? parseArticleCategories([...submittedList, ADMIN_OFFICIAL_CATEGORY])
    : submittedList;

  const fallback = isAdminOwnedArticle ? ADMIN_OFFICIAL_CATEGORY : "Quranic Reflections";
  const primaryCategory = submittedPrimary || combined[0] || fallback;
  const categories = parseArticleCategories(combined, primaryCategory);
  return {
    ok: true,
    primaryCategory,
    categories: categories.length > 0 ? categories : [primaryCategory],
  };
}

export const articleInputSchema = z
  .object({
    slug: z.string().trim().max(160).optional().default(""),
    title: z.string().trim().max(240).optional().default(""),
    title_bn: z.string().trim().max(240).optional().default(""),
    excerpt: z.string().trim().max(2000).optional().default(""),
    content: z.string().trim().min(2, "প্রবন্ধের মূল লেখা অন্তত ২ অক্ষরের হতে হবে।"),
    category: z.string().trim().max(80).optional().default(""),
    categories: z.union([z.array(z.string().trim().max(80)), z.string()]).optional().default([]),
    tags: z.union([z.array(z.string().trim().max(50)), z.string()]).optional().default([]),
    cover_image: z.string().trim().max(800).optional().default(""),
    video_url: z.string().trim().max(500).optional().default(""),
    author_name: z.string().trim().max(120).optional().default(""),
    reading_time_minutes: z.number().int().min(1).max(120).optional(),
    is_published: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    const hasTitle = data.title_bn.trim().length >= 2 || data.title.trim().length >= 2;
    if (!hasTitle) {
      ctx.addIssue({
        code: "custom",
        path: ["title_bn"],
        message: "প্রবন্ধের শিরোনাম কমপক্ষে ২ অক্ষরের হতে হবে। (Article title is required.)",
      });
    }
    if (stripHtmlToText(data.content).length < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["content"],
        message: "প্রবন্ধের মূল লেখা ফাঁকা রাখা যাবে না। (Article content is required.)",
      });
    }
    if (data.cover_image.trim() && !normalizePostImageSrc(data.cover_image)) {
      ctx.addIssue({
        code: "custom",
        path: ["cover_image"],
        message:
          "ছবির লিঙ্কটি সঠিক নয়। Cloudinary (https://res.cloudinary.com/...) বা বৈধ HTTPS ছবির লিঙ্ক দিন।",
      });
    }
    if (data.video_url.trim() && !parseYouTubeUrl(data.video_url)) {
      ctx.addIssue({
        code: "custom",
        path: ["video_url"],
        message:
          "ইউটিউব ভিডিওর লিঙ্কটি সঠিক নয়। (উদাহরণ: https://www.youtube.com/watch?v=... বা https://youtu.be/...)",
      });
    }
  });

export type ParsedArticleInput = z.infer<typeof articleInputSchema>;

export function toSlug(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base.length >= 2 ? base.slice(0, 140) : `article-${Date.now().toString(36)}`;
}

function estimateReadingMinutes(content: string): number {
  const words = stripHtmlToText(content).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

function cleanArticleBody(raw: string): string {
  return looksLikeHtml(raw) ? sanitizePostHtml(raw) : raw;
}

export async function purgeArticlesAndFeedsCache(
  c: Context<AppEnv>,
  slug?: string
): Promise<void> {
  const paths = [
    "/api/articles",
    "/api/articles?limit=3",
    "/api/authors",
    "/api/home",
    "/api/notifications",
    "/api/health",
    "/sitemap.xml",
    "/sitemap-main.xml",
  ];
  if (slug) paths.push(`/api/articles/${encodeURIComponent(slug)}`);
  await purgeEdgeCache(c, paths, [
    "/api/articles",
    "/api/authors",
    "/api/home",
    "/api/search",
    "/api/notifications",
    "/sitemap",
  ]);
}

export function scheduleArticleTranslationWarmup(
  c: Context<AppEnv>,
  article: (Omit<Article, "tags"> & { tags: string[] }) | null
): void {
  if (!article || article.is_published !== 1) return;
  try {
    const ctx = c.executionCtx;
    const usePg = isHybridPostgresEnabled(c.env) && !isPgCircuitOpen();
    ctx.waitUntil(
      (async () => {
        const bgDb = usePg ? openHyperdrivePostgresDirect(c.env) : null;
        try {
          await warmArticleTranslations(article, {
            env: c.env,
            db: bgDb,
          });
        } finally {
          await bgDb?.close().catch(() => {});
        }
      })().catch(() => {})
    );
  } catch {
    // Outside Worker ExecutionContext (e.g., local test harness)
  }
}

export async function createArticleRecord(
  c: Context<AppEnv>,
  db: HybridDb,
  d: ParsedArticleInput,
  opts: {
    authorMemberId: number | null;
    actorRole?: MemberRole;
    memberFullName?: string;
    fallbackAuthorName?: string;
  }
): Promise<{
  status: 201 | 403 | 503;
  article?: Omit<Article, "tags" | "categories"> & { categories: string[]; tags: string[] };
  error?: string;
}> {
  const titleBn = d.title_bn;
  const title = d.title || titleBn;
  const actorRole: MemberRole = opts.actorRole ?? "admin";
  const authorName = d.author_name?.trim() || opts.fallbackAuthorName || DEFAULT_EDITORIAL_AUTHOR;
  const resolvedCategories = resolveArticleCategoriesForActor({
    actorRole,
    memberId: opts.authorMemberId,
    memberFullName: opts.memberFullName,
    authorName,
    inputCategory: d.category,
    inputCategories: d.categories,
  });
  if (!resolvedCategories.ok) {
    return { status: 403, error: resolvedCategories.error };
  }
  const category = resolvedCategories.primaryCategory;
  const categories = resolvedCategories.categories;
  const serializedCategories = serializeArticleCategories(categories, category);
  const parsedTags = parseArticleTags(d.tags);
  const serializedTags = serializeArticleTags(parsedTags);
  const coverImage = d.cover_image.trim() ? (normalizePostImageSrc(d.cover_image) ?? "") : "";
  const parsedVideo = d.video_url.trim() ? parseYouTubeUrl(d.video_url) : null;
  const videoUrl = parsedVideo ? parsedVideo.watchUrl : "";

  let slug = d.slug ? toSlug(d.slug) : toSlug(title);
  const existingSlug = await db.first("SELECT id FROM articles WHERE slug = ?", [slug]);
  if (existingSlug) {
    slug = `${slug}-${Date.now().toString(36)}`;
  }

  const cleanContent = cleanArticleBody(d.content);
  const finalExcerpt = d.excerpt || buildAutoExcerpt(cleanContent);
  const readingTime = d.reading_time_minutes ?? estimateReadingMinutes(cleanContent);
  const nowIso = db.now();
  const publishedAt = d.is_published ? nowIso : null;

  try {
    const newId = await runWithArticleCategoriesSchema(db, () =>
      db.insertReturningId(
        `INSERT INTO articles (
           slug, title, title_bn, excerpt, content, category, categories, tags, cover_image, video_url,
           author_name, author_member_id, reading_time_minutes, is_published, published_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          slug,
          title,
          titleBn,
          finalExcerpt,
          cleanContent,
          category,
          serializedCategories,
          serializedTags,
          coverImage,
          videoUrl,
          authorName,
          opts.authorMemberId,
          readingTime,
          d.is_published ? 1 : 0,
          publishedAt,
          nowIso,
          nowIso,
        ]
      )
    );

    await upsertArticleTaxonomies(db, categories, parsedTags);
    const article = await db.first<Article>("SELECT * FROM articles WHERE id = ?", [newId]);
    if (!article) {
      return { status: 503, error: "Article creation could not be verified." };
    }
    const normalized = normalizeArticleRecord(article);

    await purgeArticlesAndFeedsCache(c, article.slug);
    scheduleArticleTranslationWarmup(c, normalized);
    return { status: 201, article: normalized };
  } catch (err) {
    if (isD1QuotaError(err)) {
      return {
        status: 503,
        error:
          "ডাটাবেজ দৈনিক রাইট সীমা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর বা ০৬:০০ (00:00 UTC)-র পর আবার চেষ্টা করুন।",
      };
    }
    throw err;
  }
}

export async function updateArticleRecord(
  c: Context<AppEnv>,
  db: HybridDb,
  existing: Article,
  d: ParsedArticleInput,
  opts: {
    actorRole?: MemberRole;
    actorMemberId?: number | null;
    memberFullName?: string;
    fallbackAuthorName?: string;
  }
): Promise<{
  status: 200 | 403 | 503;
  article?: Omit<Article, "tags" | "categories"> & { categories: string[]; tags: string[] };
  error?: string;
}> {
  const titleBn = d.title_bn;
  const title = d.title || titleBn || existing.title;
  const actorRole: MemberRole = opts.actorRole ?? "admin";
  const authorName =
    d.author_name?.trim() || existing.author_name || opts.fallbackAuthorName || DEFAULT_EDITORIAL_AUTHOR;
  const resolvedCategories = resolveArticleCategoriesForActor({
    actorRole,
    memberId: opts.actorMemberId ?? null,
    memberFullName: opts.memberFullName,
    authorName,
    inputCategory: d.category,
    inputCategories: d.categories,
    existingArticle: existing,
  });
  if (!resolvedCategories.ok) {
    return { status: 403, error: resolvedCategories.error };
  }
  const category = resolvedCategories.primaryCategory;
  const categories = resolvedCategories.categories;
  const serializedCategories = serializeArticleCategories(categories, category);
  const parsedTags = parseArticleTags(d.tags);
  const serializedTags = serializeArticleTags(parsedTags);
  const coverImage = d.cover_image.trim() ? (normalizePostImageSrc(d.cover_image) ?? "") : "";
  const parsedVideo = d.video_url.trim() ? parseYouTubeUrl(d.video_url) : null;
  const videoUrl = parsedVideo ? parsedVideo.watchUrl : "";

  let nextSlug = d.slug ? toSlug(d.slug) : existing.slug;
  if (nextSlug !== existing.slug) {
    const slugConflict = await db.first("SELECT id FROM articles WHERE slug = ? AND id != ?", [
      nextSlug,
      existing.id,
    ]);
    if (slugConflict) {
      nextSlug = `${nextSlug}-${existing.id}`;
    }
  }

  const cleanContent = cleanArticleBody(d.content);
  const finalExcerpt = d.excerpt || buildAutoExcerpt(cleanContent);
  const readingTime = d.reading_time_minutes ?? estimateReadingMinutes(cleanContent);
  const isPublishedInt = d.is_published ? 1 : 0;
  const nowIso = db.now();
  const publishedAt =
    isPublishedInt === 1 ? existing.published_at || nowIso : existing.published_at;

  try {
    await runWithArticleCategoriesSchema(db, () =>
      db.run(
        `UPDATE articles SET
           slug = ?,
           title = ?,
           title_bn = ?,
           excerpt = ?,
           content = ?,
           category = ?,
           categories = ?,
           tags = ?,
           cover_image = ?,
           video_url = ?,
           author_name = ?,
           reading_time_minutes = ?,
           is_published = ?,
           published_at = ?,
           updated_at = ?
         WHERE id = ?`,
        [
          nextSlug,
          title,
          titleBn,
          finalExcerpt,
          cleanContent,
          category,
          serializedCategories,
          serializedTags,
          coverImage,
          videoUrl,
          authorName,
          readingTime,
          isPublishedInt,
          publishedAt,
          nowIso,
          existing.id,
        ]
      )
    );

    await upsertArticleTaxonomies(db, categories, parsedTags);
    const article = await db.first<Article>("SELECT * FROM articles WHERE id = ?", [existing.id]);
    if (!article) {
      return { status: 503, error: "Article update could not be verified." };
    }
    const normalized = normalizeArticleRecord(article);

    await purgeArticlesAndFeedsCache(c, existing.slug);
    if (nextSlug !== existing.slug) {
      await purgeArticlesAndFeedsCache(c, nextSlug);
    }
    scheduleArticleTranslationWarmup(c, normalized);
    return { status: 200, article: normalized };
  } catch (err) {
    if (isD1QuotaError(err)) {
      return {
        status: 503,
        error:
          "ডাটাবেজ দৈনিক রাইট সীমা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে ০৬:০০ (00:00 UTC)-র পর আবার চেষ্টা করুন।",
      };
    }
    throw err;
  }
}

export async function toggleArticlePublishRecord(
  c: Context<AppEnv>,
  db: HybridDb,
  articleId: number,
  isPublished: boolean
): Promise<(Omit<Article, "tags"> & { tags: string[] }) | null> {
  const nowIso = db.now();
  await db.run(
    `UPDATE articles SET
       is_published = ?,
       published_at = CASE WHEN ? = 1 AND published_at IS NULL THEN ? ELSE published_at END,
       updated_at = ?
     WHERE id = ?`,
    [isPublished ? 1 : 0, isPublished ? 1 : 0, nowIso, nowIso, articleId]
  );

  const article = await db.first<Article>("SELECT * FROM articles WHERE id = ?", [articleId]);
  if (!article) return null;

  const normalized = normalizeArticleRecord(article);
  await purgeArticlesAndFeedsCache(c, article.slug);
  scheduleArticleTranslationWarmup(c, normalized);
  return normalized;
}
