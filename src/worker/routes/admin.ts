import { Hono } from "hono";
import { z } from "zod";
import type { Article, Ayah, AyahWord, MemberProfile, Subscriber } from "../../shared/types";
import { type AppEnv, requireAdmin } from "../lib/auth";
import { hydrateSurahIntoDb } from "../lib/quran-hydrator";

export const adminRoutes = new Hono<AppEnv>();

// Protect every /api/admin/* route
adminRoutes.use("*", requireAdmin);

const updateSurahSchema = z.object({
  name_arabic: z.string().trim().min(1),
  name_simple: z.string().trim().min(1),
  name_english: z.string().trim().min(1),
  name_bengali: z.string().trim().min(1),
  revelation_place: z.enum(["makkah", "madinah"]),
  bismillah_pre: z.union([z.boolean(), z.number().int().min(0).max(1)]),
  summary_bn: z.string().optional().default(""),
  summary_en: z.string().optional().default(""),
});

const wordInputSchema = z.object({
  id: z.number().int().positive().optional(),
  word_position: z.number().int().min(1),
  arabic_word: z.string().trim().min(1),
  transliteration: z.string().optional().default(""),
  transliteration_bn: z.string().optional().default(""),
  meaning_bn: z.string().optional().default(""),
  meaning_en: z.string().optional().default(""),
  audio_url: z.string().optional().default(""),
});

const updateAyahSchema = z.object({
  arabic_text: z.string().trim().min(1),
  transliteration: z.string().optional().default(""),
  transliteration_bn: z.string().optional().default(""),
  translation_bn: z.string().optional().default(""),
  translation_en: z.string().optional().default(""),
  tafsir_note_bn: z.string().optional().default(""),
  tafsir_note_en: z.string().optional().default(""),
  words: z.array(wordInputSchema).optional(),
});

const createAyahSchema = updateAyahSchema.extend({
  surah_number: z.number().int().min(1).max(114),
  ayah_number: z.number().int().min(1).max(286),
  juz_number: z.number().int().min(1).max(30).optional().default(1),
  page_number: z.number().int().min(1).max(604).optional().default(1),
});

const articleSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(160)
    .regex(/^[a-z0-9-]+$/, "Slug must contain only lowercase letters, numbers, and hyphens.")
    .optional(),
  title: z.string().trim().min(2, "English/Primary title is required.").max(240),
  title_bn: z.string().trim().max(240).optional().default(""),
  excerpt: z.string().trim().max(600).optional().default(""),
  content: z.string().trim().min(10, "Article content is required."),
  category: z.string().trim().min(2).max(80).optional().default("Quranic Reflections"),
  cover_image: z.string().trim().max(500).optional().default(""),
  author_name: z.string().trim().min(2).max(120).optional().default("আমিলুস সালিহাত সম্পাদকীয়"),
  reading_time_minutes: z.number().int().min(1).max(120).optional(),
  is_published: z.boolean().optional().default(false),
});

function toSlug(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
  return base || `article-${Date.now()}`;
}

function estimateReadingMinutes(content: string): number {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

// GET /api/admin/overview - Dashboard summary stats
adminRoutes.get("/overview", async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM surahs) AS total_surahs,
       (SELECT COUNT(DISTINCT surah_number) FROM ayahs) AS loaded_surahs,
       (SELECT COUNT(*) FROM ayahs) AS total_ayahs,
       (SELECT COUNT(*) FROM ayah_words) AS total_words,
       (SELECT COUNT(*) FROM articles WHERE is_published = 1) AS published_articles,
       (SELECT COUNT(*) FROM articles WHERE is_published = 0) AS draft_articles,
       (SELECT COUNT(*) FROM subscribers WHERE status = 'active') AS active_subscribers,
       (SELECT COUNT(*) FROM members) AS total_members`
  ).first();

  return c.json({ stats: row });
});

// PUT /api/admin/surahs/:number - Edit Surah metadata
adminRoutes.put("/surahs/:number", async (c) => {
  const surahNumber = Number.parseInt(c.req.param("number"), 10);
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
    return c.json({ error: "Invalid Surah number." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateSurahSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid Surah data." }, 400);
  }

  const bismillahInt =
    typeof parsed.data.bismillah_pre === "boolean"
      ? parsed.data.bismillah_pre
        ? 1
        : 0
      : parsed.data.bismillah_pre;

  await c.env.DB.prepare(
    `UPDATE surahs SET
       name_arabic = ?,
       name_simple = ?,
       name_english = ?,
       name_bengali = ?,
       revelation_place = ?,
       bismillah_pre = ?,
       summary_bn = ?,
       summary_en = ?,
       updated_at = datetime('now')
     WHERE surah_number = ?`
  )
    .bind(
      parsed.data.name_arabic,
      parsed.data.name_simple,
      parsed.data.name_english,
      parsed.data.name_bengali,
      parsed.data.revelation_place,
      bismillahInt,
      parsed.data.summary_bn,
      parsed.data.summary_en,
      surahNumber
    )
    .run();

  const surah = await c.env.DB.prepare("SELECT * FROM surahs WHERE surah_number = ?")
    .bind(surahNumber)
    .first();

  return c.json({ surah });
});

// POST /api/admin/surahs/:number/sync - Sync or re-import Surah from Quran.com API into D1
adminRoutes.post("/surahs/:number/sync", async (c) => {
  const surahNumber = Number.parseInt(c.req.param("number"), 10);
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
    return c.json({ error: "Invalid Surah number." }, 400);
  }
  const body = await c.req.json().catch(() => ({}));
  const overwrite = Boolean(body?.overwrite);

  const result = await hydrateSurahIntoDb(c.env.DB, surahNumber, { overwrite });
  return c.json({ surahNumber, overwrite, ...result });
});

// POST /api/admin/ayahs - Create or upsert an Ayah
adminRoutes.post("/ayahs", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createAyahSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid Ayah data." }, 400);
  }

  const d = parsed.data;
  const verseKey = `${d.surah_number}:${d.ayah_number}`;

  await c.env.DB.prepare(
    `INSERT INTO ayahs (
       surah_number, ayah_number, verse_key, juz_number, page_number,
       arabic_text, transliteration, transliteration_bn, translation_bn, translation_en,
       tafsir_note_bn, tafsir_note_en
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(verse_key) DO UPDATE SET
       juz_number = excluded.juz_number,
       page_number = excluded.page_number,
       arabic_text = excluded.arabic_text,
       transliteration = excluded.transliteration,
       transliteration_bn = excluded.transliteration_bn,
       translation_bn = excluded.translation_bn,
       translation_en = excluded.translation_en,
       tafsir_note_bn = excluded.tafsir_note_bn,
       tafsir_note_en = excluded.tafsir_note_en,
       updated_at = datetime('now')`
  )
    .bind(
      d.surah_number,
      d.ayah_number,
      verseKey,
      d.juz_number,
      d.page_number,
      d.arabic_text,
      d.transliteration,
      d.transliteration_bn,
      d.translation_bn,
      d.translation_en,
      d.tafsir_note_bn,
      d.tafsir_note_en
    )
    .run();

  const savedAyah = await c.env.DB.prepare("SELECT * FROM ayahs WHERE verse_key = ?")
    .bind(verseKey)
    .first<Ayah>();

  if (savedAyah && d.words) {
    await replaceAyahWords(c.env.DB, savedAyah, d.words);
  }

  const words = savedAyah
    ? (
        await c.env.DB.prepare(
          "SELECT * FROM ayah_words WHERE ayah_id = ? ORDER BY word_position ASC"
        )
          .bind(savedAyah.id)
          .all<AyahWord>()
      ).results
    : [];

  return c.json({ ayah: savedAyah ? { ...savedAyah, words } : null }, 201);
});

async function replaceAyahWords(
  db: D1Database,
  ayah: Pick<Ayah, "id" | "surah_number" | "ayah_number">,
  words: Array<z.infer<typeof wordInputSchema>>
): Promise<void> {
  await db.prepare("DELETE FROM ayah_words WHERE ayah_id = ?").bind(ayah.id).run();
  if (words.length === 0) return;

  const sorted = [...words].sort((a, b) => a.word_position - b.word_position);
  const stmts = sorted.map((w, idx) =>
    db
      .prepare(
        `INSERT INTO ayah_words (
           ayah_id, surah_number, ayah_number, word_position,
           arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        ayah.id,
        ayah.surah_number,
        ayah.ayah_number,
        w.word_position || idx + 1,
        w.arabic_word,
        w.transliteration ?? "",
        w.transliteration_bn ?? "",
        w.meaning_bn ?? "",
        w.meaning_en ?? "",
        w.audio_url ?? ""
      )
  );

  for (let i = 0; i < stmts.length; i += 50) {
    await db.batch(stmts.slice(i, i + 50));
  }
}

// PUT /api/admin/ayahs/:id - Live edit an Ayah and its Word-by-Word meanings in D1
adminRoutes.put("/ayahs/:id", async (c) => {
  const ayahId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(ayahId) || ayahId <= 0) {
    return c.json({ error: "Invalid Ayah ID." }, 400);
  }

  const existing = await c.env.DB.prepare("SELECT * FROM ayahs WHERE id = ?")
    .bind(ayahId)
    .first<Ayah>();

  if (!existing) {
    return c.json({ error: "Ayah not found." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateAyahSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid Ayah update." }, 400);
  }

  const d = parsed.data;
  await c.env.DB.prepare(
    `UPDATE ayahs SET
       arabic_text = ?,
       transliteration = ?,
       transliteration_bn = ?,
       translation_bn = ?,
       translation_en = ?,
       tafsir_note_bn = ?,
       tafsir_note_en = ?,
       updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      d.arabic_text,
      d.transliteration,
      d.transliteration_bn,
      d.translation_bn,
      d.translation_en,
      d.tafsir_note_bn,
      d.tafsir_note_en,
      ayahId
    )
    .run();

  if (d.words !== undefined) {
    await replaceAyahWords(c.env.DB, existing, d.words);
  }

  const [updatedAyah, wordsRes] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM ayahs WHERE id = ?").bind(ayahId).first<Ayah>(),
    c.env.DB.prepare("SELECT * FROM ayah_words WHERE ayah_id = ? ORDER BY word_position ASC")
      .bind(ayahId)
      .all<AyahWord>(),
  ]);

  return c.json({ ayah: updatedAyah ? { ...updatedAyah, words: wordsRes.results } : null });
});

// DELETE /api/admin/ayahs/:id - Remove an Ayah
adminRoutes.delete("/ayahs/:id", async (c) => {
  const ayahId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(ayahId) || ayahId <= 0) {
    return c.json({ error: "Invalid Ayah ID." }, 400);
  }
  await c.env.DB.prepare("DELETE FROM ayahs WHERE id = ?").bind(ayahId).run();
  return c.json({ ok: true });
});

// PUT /api/admin/words/:id - Quick single word-by-word update
adminRoutes.put("/words/:id", async (c) => {
  const wordId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(wordId) || wordId <= 0) {
    return c.json({ error: "Invalid Word ID." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = wordInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid Word input." }, 400);
  }

  const w = parsed.data;
  await c.env.DB.prepare(
    `UPDATE ayah_words SET
       arabic_word = ?,
       transliteration = ?,
       transliteration_bn = ?,
       meaning_bn = ?,
       meaning_en = ?,
       audio_url = ?,
       updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      w.arabic_word,
      w.transliteration,
      w.transliteration_bn,
      w.meaning_bn,
      w.meaning_en,
      w.audio_url,
      wordId
    )
    .run();

  const word = await c.env.DB.prepare("SELECT * FROM ayah_words WHERE id = ?")
    .bind(wordId)
    .first<AyahWord>();

  return c.json({ word });
});

// Articles Admin CRUD
adminRoutes.get("/articles", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM articles ORDER BY updated_at DESC, id DESC"
  ).all<Article>();
  return c.json({ articles: results });
});

adminRoutes.post("/articles", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = articleSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid article input." }, 400);
  }

  const d = parsed.data;
  let slug = d.slug ? d.slug : toSlug(d.title);

  // Ensure slug uniqueness
  const existingSlug = await c.env.DB.prepare("SELECT id FROM articles WHERE slug = ?")
    .bind(slug)
    .first();
  if (existingSlug) {
    slug = `${slug}-${Date.now().toString(36)}`;
  }

  const readingTime = d.reading_time_minutes ?? estimateReadingMinutes(d.content);
  const publishedAt = d.is_published ? new Date().toISOString() : null;

  const res = await c.env.DB.prepare(
    `INSERT INTO articles (
       slug, title, title_bn, excerpt, content, category, cover_image,
       author_name, reading_time_minutes, is_published, published_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      slug,
      d.title,
      d.title_bn,
      d.excerpt,
      d.content,
      d.category,
      d.cover_image,
      d.author_name,
      readingTime,
      d.is_published ? 1 : 0,
      publishedAt
    )
    .run();

  const article = await c.env.DB.prepare("SELECT * FROM articles WHERE id = ?")
    .bind(Number(res.meta.last_row_id))
    .first<Article>();

  return c.json({ article }, 201);
});

adminRoutes.put("/articles/:id", async (c) => {
  const articleId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return c.json({ error: "Invalid Article ID." }, 400);
  }

  const existing = await c.env.DB.prepare("SELECT * FROM articles WHERE id = ?")
    .bind(articleId)
    .first<Article>();
  if (!existing) {
    return c.json({ error: "Article not found." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = articleSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid article input." }, 400);
  }

  const d = parsed.data;
  const nextSlug = d.slug || existing.slug;
  const readingTime = d.reading_time_minutes ?? estimateReadingMinutes(d.content);
  const isPublishedInt = d.is_published ? 1 : 0;
  const publishedAt =
    isPublishedInt === 1 ? existing.published_at || new Date().toISOString() : existing.published_at;

  await c.env.DB.prepare(
    `UPDATE articles SET
       slug = ?,
       title = ?,
       title_bn = ?,
       excerpt = ?,
       content = ?,
       category = ?,
       cover_image = ?,
       author_name = ?,
       reading_time_minutes = ?,
       is_published = ?,
       published_at = ?,
       updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      nextSlug,
      d.title,
      d.title_bn,
      d.excerpt,
      d.content,
      d.category,
      d.cover_image,
      d.author_name,
      readingTime,
      isPublishedInt,
      publishedAt,
      articleId
    )
    .run();

  const article = await c.env.DB.prepare("SELECT * FROM articles WHERE id = ?")
    .bind(articleId)
    .first<Article>();

  return c.json({ article });
});

adminRoutes.patch("/articles/:id/publish", async (c) => {
  const articleId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return c.json({ error: "Invalid Article ID." }, 400);
  }

  const body = await c.req.json().catch(() => ({}));
  const isPublished = Boolean(body?.is_published);

  await c.env.DB.prepare(
    `UPDATE articles SET
       is_published = ?,
       published_at = CASE WHEN ? = 1 AND published_at IS NULL THEN datetime('now') ELSE published_at END,
       updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(isPublished ? 1 : 0, isPublished ? 1 : 0, articleId)
    .run();

  const article = await c.env.DB.prepare("SELECT * FROM articles WHERE id = ?")
    .bind(articleId)
    .first<Article>();

  if (!article) {
    return c.json({ error: "Article not found." }, 404);
  }

  return c.json({ article });
});

adminRoutes.delete("/articles/:id", async (c) => {
  const articleId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return c.json({ error: "Invalid Article ID." }, 400);
  }
  await c.env.DB.prepare("DELETE FROM articles WHERE id = ?").bind(articleId).run();
  return c.json({ ok: true });
});

// Subscribers & Members Admin Views
adminRoutes.get("/subscribers", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM subscribers ORDER BY created_at DESC LIMIT 500"
  ).all<Subscriber>();
  return c.json({ subscribers: results });
});

adminRoutes.get("/members", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, email, full_name, role, membership_tier, membership_status,
            billing_provider, bio, preferred_reading_mode, last_login_at, created_at
     FROM members
     ORDER BY created_at DESC
     LIMIT 500`
  ).all<MemberProfile>();
  return c.json({ members: results });
});

adminRoutes.patch("/members/:id", async (c) => {
  const memberId = Number.parseInt(c.req.param("id"), 10);
  if (!Number.isInteger(memberId) || memberId <= 0) {
    return c.json({ error: "Invalid Member ID." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    membership_tier: z.enum(["free", "supporter", "patron"]).optional(),
    membership_status: z.enum(["active", "pending", "cancelled", "suspended"]).optional(),
    role: z.enum(["member", "admin"]).optional(),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid member update." }, 400);
  }

  const updates: string[] = [];
  const params: Array<string | number> = [];
  if (parsed.data.membership_tier) {
    updates.push("membership_tier = ?");
    params.push(parsed.data.membership_tier);
  }
  if (parsed.data.membership_status) {
    updates.push("membership_status = ?");
    params.push(parsed.data.membership_status);
  }
  if (parsed.data.role) {
    updates.push("role = ?");
    params.push(parsed.data.role);
  }

  if (updates.length > 0) {
    updates.push("updated_at = datetime('now')");
    params.push(memberId);
    await c.env.DB.prepare(`UPDATE members SET ${updates.join(", ")} WHERE id = ?`)
      .bind(...params)
      .run();
  }

  const member = await c.env.DB.prepare(
    `SELECT id, email, full_name, role, membership_tier, membership_status,
            billing_provider, bio, preferred_reading_mode, last_login_at, created_at
     FROM members WHERE id = ?`
  )
    .bind(memberId)
    .first<MemberProfile>();

  return c.json({ member });
});
