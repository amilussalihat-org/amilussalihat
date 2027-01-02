import { type Context, Hono } from "hono";
import { z } from "zod";
import type { CustomPage } from "../../shared/types";
import {
  looksLikeHtml,
  markdownToHtml,
  sanitizePostHtml,
  stripHtmlToText,
} from "../../shared/post-html";
import type { AppEnv } from "../lib/auth";
import { purgeEdgeCache, withEdgeCache } from "../lib/cache";
import { isD1QuotaError } from "../lib/comments";
import { getCommunityDb, type HybridDb } from "../lib/hybrid-db";
import { toSlug } from "../lib/article-service";
import { runWithCustomPagesTable } from "../lib/site-store";

export const pageRoutes = new Hono<AppEnv>();

export const customPageInputSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .max(100)
      .optional()
      .default("")
      .refine((v) => v === "" || /^[a-z0-9-]+$/i.test(v), {
        message: "স্লাগে শুধুমাত্র ইংরেজি অক্ষর (a-z), সংখ্যা এবং হাইফেন (-) ব্যবহার করুন।",
      }),
    title_bn: z.string().trim().max(200).optional().default(""),
    title_en: z.string().trim().max(200).optional().default(""),
    content_bn: z.string().max(120000).optional().default(""),
    content_en: z.string().max(120000).optional().default(""),
    meta_description_bn: z.string().trim().max(400).optional().default(""),
    meta_description_en: z.string().trim().max(400).optional().default(""),
    is_published: z.boolean().optional().default(true),
    show_in_header: z.boolean().optional().default(false),
    show_in_footer: z.boolean().optional().default(true),
    sort_order: z.coerce.number().int().min(0).max(9999).optional().default(50),
  })
  .superRefine((d, ctx) => {
    if (d.title_bn.trim().length < 2 && d.title_en.trim().length < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["title_bn"],
        message: "পেইজের শিরোনাম কমপক্ষে ২ অক্ষরের হতে হবে। (Page title is required.)",
      });
    }
    const hasBnBody = stripHtmlToText(d.content_bn).length >= 2;
    const hasEnBody = stripHtmlToText(d.content_en).length >= 2;
    if (!hasBnBody && !hasEnBody) {
      ctx.addIssue({
        code: "custom",
        path: ["content_bn"],
        message: "পেইজের মূল বিষয়বস্তু ফাঁকা রাখা যাবে না। (Page rich-text content is required.)",
      });
    }
  });

export type ParsedCustomPageInput = z.infer<typeof customPageInputSchema>;

function normalizeCustomPageContent(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return looksLikeHtml(trimmed) ? sanitizePostHtml(trimmed) : sanitizePostHtml(markdownToHtml(trimmed));
}

function normalizeCustomPageSlug(rawSlug: string, fallbackTitle: string): string {
  const clean = rawSlug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  if (clean.length >= 2) return clean.slice(0, 100);
  const fromTitle = toSlug(fallbackTitle);
  return fromTitle.startsWith("article-") ? `page-${fromTitle.slice("article-".length)}` : fromTitle;
}

export async function purgeCustomPagesCache(c: Context<AppEnv>, slugs: string[] = []): Promise<void> {
  const paths = [
    "/api/pages",
    "/api/site-settings/public",
    "/api/home",
    "/sitemap.xml",
    "/sitemap-main.xml",
    ...slugs.filter(Boolean).map((s) => `/api/pages/${encodeURIComponent(s)}`),
  ];
  await purgeEdgeCache(c, paths, [
    "/api/pages",
    "/api/site-settings",
    "/api/home",
    "/sitemap",
  ]);
}

export async function createCustomPageRecord(
  c: Context<AppEnv>,
  db: HybridDb,
  d: ParsedCustomPageInput,
  authorMemberId: number | null
): Promise<{ status: 201 | 503; page?: CustomPage; error?: string }> {
  const titleBn = d.title_bn.trim() || d.title_en.trim();
  const titleEn = d.title_en.trim();
  const contentBn = normalizeCustomPageContent(d.content_bn);
  const contentEn = normalizeCustomPageContent(d.content_en);
  let slug = normalizeCustomPageSlug(d.slug, titleEn || titleBn);

  try {
    const existingSlug = await runWithCustomPagesTable(db, () =>
      db.first("SELECT id FROM custom_pages WHERE slug = ?", [slug])
    );
    if (existingSlug) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }

    const nowIso = db.now();
    const newId = await runWithCustomPagesTable(db, () =>
      db.insertReturningId(
        `INSERT INTO custom_pages (
           slug, title_bn, title_en, content_bn, content_en,
           meta_description_bn, meta_description_en,
           is_published, show_in_header, show_in_footer, sort_order,
           author_member_id, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          slug,
          titleBn,
          titleEn,
          contentBn,
          contentEn,
          d.meta_description_bn.trim(),
          d.meta_description_en.trim(),
          d.is_published ? 1 : 0,
          d.show_in_header ? 1 : 0,
          d.show_in_footer ? 1 : 0,
          d.sort_order,
          authorMemberId,
          nowIso,
          nowIso,
        ]
      )
    );

    const created = await db.first<CustomPage>("SELECT * FROM custom_pages WHERE id = ?", [newId]);
    if (!created) {
      return { status: 503, error: "Page creation could not be verified." };
    }
    await purgeCustomPagesCache(c, [created.slug]);
    return { status: 201, page: created };
  } catch (err) {
    if (isD1QuotaError(err)) {
      return {
        status: 503,
        error: "ডাটাবেজ দৈনিক রাইট সীমা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।",
      };
    }
    throw err;
  }
}

export async function updateCustomPageRecord(
  c: Context<AppEnv>,
  db: HybridDb,
  existing: CustomPage,
  d: ParsedCustomPageInput
): Promise<{ status: 200 | 409 | 503; page?: CustomPage; error?: string }> {
  const titleBn = d.title_bn.trim() || d.title_en.trim() || existing.title_bn;
  const titleEn = d.title_en.trim();
  const contentBn = normalizeCustomPageContent(d.content_bn);
  const contentEn = normalizeCustomPageContent(d.content_en);
  const nextSlug = d.slug.trim()
    ? normalizeCustomPageSlug(d.slug, titleEn || titleBn)
    : existing.slug;

  try {
    if (nextSlug !== existing.slug) {
      const conflict = await runWithCustomPagesTable(db, () =>
        db.first("SELECT id FROM custom_pages WHERE slug = ? AND id != ?", [nextSlug, existing.id])
      );
      if (conflict) {
        return {
          status: 409,
          error: `স্লাগ "${nextSlug}" ইতিমধ্যে অন্য পেইজে ব্যবহৃত হয়েছে। অন্য একটি স্লাগ দিন।`,
        };
      }
    }

    const nowIso = db.now();
    await runWithCustomPagesTable(db, () =>
      db.run(
        `UPDATE custom_pages SET
           slug = ?,
           title_bn = ?,
           title_en = ?,
           content_bn = ?,
           content_en = ?,
           meta_description_bn = ?,
           meta_description_en = ?,
           is_published = ?,
           show_in_header = ?,
           show_in_footer = ?,
           sort_order = ?,
           updated_at = ?
         WHERE id = ?`,
        [
          nextSlug,
          titleBn,
          titleEn,
          contentBn,
          contentEn,
          d.meta_description_bn.trim(),
          d.meta_description_en.trim(),
          d.is_published ? 1 : 0,
          d.show_in_header ? 1 : 0,
          d.show_in_footer ? 1 : 0,
          d.sort_order,
          nowIso,
          existing.id,
        ]
      )
    );

    const updated = await db.first<CustomPage>("SELECT * FROM custom_pages WHERE id = ?", [
      existing.id,
    ]);
    if (!updated) {
      return { status: 503, error: "Page update could not be verified." };
    }
    await purgeCustomPagesCache(c, [existing.slug, nextSlug]);
    return { status: 200, page: updated };
  } catch (err) {
    if (isD1QuotaError(err)) {
      return {
        status: 503,
        error: "ডাটাবেজ দৈনিক রাইট সীমা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।",
      };
    }
    throw err;
  }
}

// GET /api/pages - Public summary list of published custom pages
pageRoutes.get("/pages", (c) =>
  withEdgeCache(c, 3600, async () => {
    const db = getCommunityDb(c);
    const pages = await runWithCustomPagesTable(db, () =>
      db.all<
        Pick<
          CustomPage,
          | "id"
          | "slug"
          | "title_bn"
          | "title_en"
          | "meta_description_bn"
          | "meta_description_en"
          | "show_in_header"
          | "show_in_footer"
          | "sort_order"
          | "updated_at"
        >
      >(
        `SELECT id, slug, title_bn, title_en, meta_description_bn, meta_description_en,
                show_in_header, show_in_footer, sort_order, updated_at
         FROM custom_pages
         WHERE is_published = 1
         ORDER BY sort_order ASC, id ASC
         LIMIT 100`
      )
    ).catch(() => []);
    return c.json({ pages });
  })
);

// GET /api/pages/:slug - Serve a published custom page (Admins can also preview drafts)
pageRoutes.get("/pages/:slug", async (c) => {
  const slug = c.req.param("slug").trim().toLowerCase();
  const authUser = c.get("authUser");

  const loadPage = async () => {
    const db = getCommunityDb(c);
    const page = await runWithCustomPagesTable(db, () =>
      db.first<CustomPage>("SELECT * FROM custom_pages WHERE slug = ? LIMIT 1", [slug])
    ).catch(() => null);

    if (!page) {
      return c.json({ error: "Page not found." }, 404);
    }
    if (page.is_published !== 1 && authUser?.role !== "admin") {
      return c.json({ error: "Page not found." }, 404);
    }
    return c.json({ page });
  };

  if (authUser?.role === "admin") {
    c.header("Cache-Control", "no-store, no-cache, must-revalidate, private");
    return loadPage();
  }
  return withEdgeCache(c, 3600, loadPage);
});
