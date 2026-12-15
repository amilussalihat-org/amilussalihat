import { Hono } from "hono";
import { z } from "zod";
import type {
  MemberBookmark,
  NotificationsFeedResponse,
  SiteNotificationItem,
  UserPersonalSettings,
} from "../../shared/types";
import { buildAutoExcerpt } from "../../shared/post-html";
import { normalizeArticleRecord } from "../../shared/site-settings";
import { stripHtmlFootnotes, toBengaliDigits } from "../../shared/transliteration";
import {
  mergeUserPersonalSettings,
  parsePersonalSettingsJson,
  sanitizeUserPersonalSettings,
} from "../../shared/personal-settings";
import {
  type AppEnv,
  createSession,
  destroySession,
  getMemberProfileForSession,
  requireAuth,
  setNoStoreAuthHeaders,
} from "../lib/auth";
import { hashPassword, timingSafeStringEqual, verifyPassword } from "../lib/crypto";
import { withEdgeCache } from "../lib/cache";
import { getCommunityDb, type HybridDb } from "../lib/hybrid-db";
import {
  isMissingTableError,
  loadActiveTranslationSources,
  STATIC_SURAH_CUTOFF,
} from "../lib/quran-hydrator";
import { loadSocialLinks } from "../lib/site-store";
import { translateBatchBnToEn } from "../lib/translator";

export const communityRoutes = new Hono<AppEnv>();

const subscribeSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  name: z.string().trim().max(120).optional().default(""),
  preferred_language: z.enum(["bn", "en", "both"]).optional().default("bn"),
  source: z.string().trim().max(60).optional().default("website"),
});

const registerSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  full_name: z.string().trim().min(2, "Name must be at least 2 characters.").max(120),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
  membership_tier: z.enum(["free", "supporter", "patron"]).optional().default("free"),
  subscribe_newsletter: z.boolean().optional().default(true),
});

const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required."),
  password: z.string().min(1, "Password is required.").max(128),
});

const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(2).max(120).optional(),
  bio: z.string().trim().max(500).optional(),
  preferred_reading_mode: z.string().trim().max(40).optional(),
  membership_tier: z.enum(["free", "supporter", "patron"]).optional(),
});

const personalSettingsPatchSchema = z.object({
  theme: z.enum(["light", "dark"]).optional(),
  lang: z.enum(["bn", "en"]).optional(),
  reciterId: z.string().trim().min(1).max(80).optional(),
  readingPrefs: z.record(z.string(), z.unknown()).optional(),
});

const bookmarkSchema = z.object({
  surah_number: z.number().int().min(1).max(114),
  ayah_number: z.number().int().min(1).max(286),
  verse_key: z.string().trim().regex(/^\d{1,3}:\d{1,3}$/),
  note: z.string().trim().max(500).optional().default(""),
});

// POST /api/subscribers - Subscribe to newsletter in D1
communityRoutes.post("/subscribers", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid subscription input." }, 400);
  }

  const email = parsed.data.email.toLowerCase();
  const db = getCommunityDb(c);
  const nowIso = db.now();
  await db.run(
    `INSERT INTO subscribers (email, name, preferred_language, status, source, created_at, updated_at)
     VALUES (?, ?, ?, 'active', ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET
       name = CASE WHEN excluded.name != '' THEN excluded.name ELSE subscribers.name END,
       preferred_language = excluded.preferred_language,
       status = 'active',
       updated_at = ?`,
    [email, parsed.data.name, parsed.data.preferred_language, parsed.data.source, nowIso, nowIso, nowIso]
  );

  return c.json(
    {
      message: "জাযাকাল্লাহু খাইরান! আপনার ইমেইল সাবস্ক্রিপশন সফলভাবে সম্পন্ন হয়েছে।",
      email,
    },
    201
  );
});

// POST /api/subscribers/unsubscribe - Unsubscribe from newsletter
communityRoutes.post("/subscribers/unsubscribe", async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email) {
    return c.json({ error: "Email is required." }, 400);
  }

  const db = getCommunityDb(c);
  await db.run(
    "UPDATE subscribers SET status = 'unsubscribed', updated_at = ? WHERE email = ?",
    [db.now(), email]
  );

  return c.json({ message: "You have been unsubscribed." });
});

// POST /api/auth/register - Register a new member account in D1
communityRoutes.post("/auth/register", async (c) => {
  setNoStoreAuthHeaders(c);
  const body = await c.req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid registration details." }, 400);
  }

  const email = parsed.data.email.toLowerCase();
  const db = getCommunityDb(c);
  const existing = await db.first<{ id: number }>("SELECT id FROM members WHERE email = ?", [
    email,
  ]);

  if (existing) {
    return c.json({ error: "An account with this email already exists." }, 409);
  }

  const passwordHash = await hashPassword(parsed.data.password);
  // Extensible billing readiness: free activates immediately; paid tiers start as 'pending' unless upgraded via billing/admin
  const initialStatus = parsed.data.membership_tier === "free" ? "active" : "pending";
  const nowIso = db.now();

  let memberId: number;
  try {
    memberId = await db.insertReturningId(
      `INSERT INTO members (email, full_name, password_hash, role, membership_tier, membership_status, last_login_at, created_at, updated_at)
       VALUES (?, ?, ?, 'member', ?, ?, ?, ?, ?)`,
      [
        email,
        parsed.data.full_name,
        passwordHash,
        parsed.data.membership_tier,
        initialStatus,
        nowIso,
        nowIso,
        nowIso,
      ]
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("limit") || msg.includes("D1_ERROR")) {
      return c.json(
        {
          error:
            "নতুন নিবন্ধন সাময়িকভাবে সীমাবদ্ধ (D1 daily write limit reached — resets at 00:00 UTC). বিদ্যমান অ্যাকাউন্ট দিয়ে সাইন-ইন সচল রয়েছে।",
        },
        503
      );
    }
    throw err;
  }

  if (parsed.data.subscribe_newsletter) {
    try {
      await db.run(
        `INSERT INTO subscribers (email, name, preferred_language, status, source, created_at, updated_at)
         VALUES (?, ?, 'bn', 'active', 'membership_signup', ?, ?)
         ON CONFLICT(email) DO UPDATE SET status = 'active', updated_at = ?`,
        [email, parsed.data.full_name, nowIso, nowIso, nowIso]
      );
    } catch {
      // Non-fatal newsletter sync if write limit hit
    }
  }

  await createSession(c, {
    memberId,
    email,
    fullName: parsed.data.full_name,
    role: "member",
  });

  const user = await getMemberProfileForSession(db, {
    sessionIdHash: "",
    memberId,
    email,
    fullName: parsed.data.full_name,
    role: "member",
  });

  return c.json({ user }, 201);
});

// POST /api/auth/login - Sign in as Member or Admin
communityRoutes.post("/auth/login", async (c) => {
  setNoStoreAuthHeaders(c);
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid login payload." }, 400);
  }

  const email = parsed.data.email.toLowerCase();
  const password = parsed.data.password;
  const db = getCommunityDb(c);
  const nowIso = db.now();

  // 1. Check Worker secret-backed admin credentials (if configured)
  const envAdminEmail = (c.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const envAdminPass = c.env.ADMIN_PASSWORD ?? "";

  if (envAdminEmail && envAdminPass) {
    const [emailMatches, passMatches] = await Promise.all([
      timingSafeStringEqual(email, envAdminEmail),
      timingSafeStringEqual(password, envAdminPass),
    ]);

    if (emailMatches && passMatches) {
      const dbAdmin = await db.first<{ id: number; full_name: string }>(
        "SELECT id, full_name FROM members WHERE email = ? AND role = 'admin'",
        [email]
      );

      if (dbAdmin) {
        try {
          await db.run("UPDATE members SET last_login_at = ? WHERE id = ?", [nowIso, dbAdmin.id]);
        } catch {
          // Non-fatal on read-only fallback
        }
      }

      await createSession(c, {
        memberId: dbAdmin?.id ?? null,
        email,
        fullName: dbAdmin?.full_name ?? "আমিলুস সালিহাত Admin",
        role: "admin",
      });

      const user = await getMemberProfileForSession(db, {
        sessionIdHash: "",
        memberId: dbAdmin?.id ?? null,
        email,
        fullName: dbAdmin?.full_name ?? "আমিলুস সালিহাত Admin",
        role: "admin",
      });

      return c.json({ user });
    }
  }

  // 2. Check community members table (supports both 'member' and 'admin' roles)
  const memberRow = await db.first<{
    id: number;
    email: string;
    full_name: string;
    password_hash: string;
    role: "member" | "admin";
    membership_status: string;
  }>(
    `SELECT id, email, full_name, password_hash, role, membership_status
     FROM members
     WHERE email = ?`,
    [email]
  );

  if (!memberRow) {
    return c.json({ error: "Invalid email or password." }, 401);
  }

  const valid = await verifyPassword(password, memberRow.password_hash);
  if (!valid) {
    return c.json({ error: "Invalid email or password." }, 401);
  }

  if (memberRow.membership_status === "suspended") {
    return c.json({ error: "This account is currently suspended." }, 403);
  }

  try {
    await db.run("UPDATE members SET last_login_at = ? WHERE id = ?", [nowIso, memberRow.id]);
  } catch {
    // Non-fatal
  }

  await createSession(c, {
    memberId: memberRow.id,
    email: memberRow.email,
    fullName: memberRow.full_name,
    role: memberRow.role,
  });

  const user = await getMemberProfileForSession(db, {
    sessionIdHash: "",
    memberId: memberRow.id,
    email: memberRow.email,
    fullName: memberRow.full_name,
    role: memberRow.role,
  });

  return c.json({ user });
});

// POST /api/auth/logout - Revoke current session
communityRoutes.post("/auth/logout", async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});

// GET /api/site-settings/social-links - Public footer social links & contact email
communityRoutes.get("/site-settings/social-links", (c) =>
  withEdgeCache(c, 3600, async () => {
    const db = getCommunityDb(c);
    const socialLinks = await loadSocialLinks(db);
    return c.json({ socialLinks });
  })
);

// GET /api/auth/me - Return current authenticated member/admin or null
communityRoutes.get("/auth/me", async (c) => {
  setNoStoreAuthHeaders(c);
  const authUser = c.get("authUser");
  if (!authUser) {
    return c.json({ user: null });
  }
  const db = getCommunityDb(c);
  const user = await getMemberProfileForSession(db, authUser);
  return c.json({ user });
});

async function resolveOrProvisionMemberId(
  db: HybridDb,
  authUser: { memberId: number | null; email: string; fullName: string; role: "member" | "admin" },
  provisionIfMissing = false
): Promise<number | null> {
  if (authUser.memberId !== null) return authUser.memberId;

  const emailLower = authUser.email.toLowerCase();
  const existing = await db.first<{ id: number }>(
    "SELECT id FROM members WHERE email = ? LIMIT 1",
    [emailLower]
  );
  if (existing) return existing.id;

  if (!provisionIfMissing) return null;

  const nowIso = db.now();
  return db.insertReturningId(
    `INSERT INTO members (email, full_name, password_hash, role, membership_tier, membership_status, last_login_at, created_at, updated_at)
     VALUES (?, ?, '__env_admin__', ?, 'patron', 'active', ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET updated_at = ?`,
    [emailLower, authUser.fullName || "Administrator", authUser.role, nowIso, nowIso, nowIso, nowIso]
  );
}

// PATCH /api/member/profile - Update authenticated member profile / tier preference
communityRoutes.patch("/member/profile", requireAuth, async (c) => {
  const authUser = c.get("authUser");
  if (!authUser) {
    return c.json({ error: "Authentication required." }, 401);
  }
  const db = getCommunityDb(c);
  const memberId = await resolveOrProvisionMemberId(db, authUser, authUser.role === "admin");
  if (memberId === null) {
    return c.json({ error: "Profile editing is available for registered member accounts." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid profile data." }, 400);
  }

  const updates: string[] = [];
  const params: Array<string | number> = [];

  if (parsed.data.full_name !== undefined) {
    updates.push("full_name = ?");
    params.push(parsed.data.full_name);
  }
  if (parsed.data.bio !== undefined) {
    updates.push("bio = ?");
    params.push(parsed.data.bio);
  }
  if (parsed.data.preferred_reading_mode !== undefined) {
    updates.push("preferred_reading_mode = ?");
    params.push(parsed.data.preferred_reading_mode);
  }
  if (parsed.data.membership_tier !== undefined) {
    updates.push("membership_tier = ?");
    params.push(parsed.data.membership_tier);
    updates.push("membership_status = ?");
    params.push(parsed.data.membership_tier === "free" ? "active" : "pending");
  }

  if (updates.length > 0) {
    updates.push("updated_at = ?");
    params.push(db.now());
    params.push(memberId);
    await db.run(`UPDATE members SET ${updates.join(", ")} WHERE id = ?`, params);
  }

  const user = await getMemberProfileForSession(db, authUser);
  return c.json({ user });
});

// PUT /api/member/settings - Persist authenticated member personal settings
communityRoutes.put("/member/settings", requireAuth, async (c) => {
  setNoStoreAuthHeaders(c);
  const authUser = c.get("authUser");
  if (!authUser) {
    return c.json({ error: "Authentication required." }, 401);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = personalSettingsPatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid personal settings payload." },
      400
    );
  }

  const cleanPatch: UserPersonalSettings = sanitizeUserPersonalSettings(parsed.data);
  const db = getCommunityDb(c);
  const memberId = await resolveOrProvisionMemberId(db, authUser, true);
  if (memberId === null) {
    return c.json({ error: "Could not resolve member account." }, 400);
  }

  const targetRow = await db.first<{ id: number; personal_settings_json?: string | null }>(
    "SELECT id, personal_settings_json FROM members WHERE id = ? LIMIT 1",
    [memberId]
  );

  const existing = parsePersonalSettingsJson(targetRow?.personal_settings_json);
  const nowIso = db.now();
  const merged = mergeUserPersonalSettings(existing, {
    ...cleanPatch,
    updated_at: nowIso,
  });
  const serialized = JSON.stringify(merged);
  const modePatch = merged.readingPrefs?.readingMode;

  if (modePatch) {
    await db.run(
      "UPDATE members SET personal_settings_json = ?, preferred_reading_mode = ?, updated_at = ? WHERE id = ?",
      [serialized, modePatch, nowIso, memberId]
    );
  } else {
    await db.run(
      "UPDATE members SET personal_settings_json = ?, updated_at = ? WHERE id = ?",
      [serialized, nowIso, memberId]
    );
  }

  const user = await getMemberProfileForSession(db, authUser);
  return c.json({ personal_settings: merged, user });
});

// Member Bookmarks
communityRoutes.get("/member/bookmarks", requireAuth, async (c) => {
  const authUser = c.get("authUser");
  if (!authUser) {
    return c.json({ bookmarks: [] });
  }
  const db = getCommunityDb(c);
  const memberId = await resolveOrProvisionMemberId(db, authUser, false);
  if (memberId === null) {
    return c.json({ bookmarks: [] });
  }
  const bookmarks = await db.all<MemberBookmark>(
    `SELECT id, surah_number, ayah_number, verse_key, note, created_at
     FROM member_bookmarks
     WHERE member_id = ?
     ORDER BY created_at DESC`,
    [memberId]
  );

  return c.json({ bookmarks });
});

communityRoutes.post("/member/bookmarks", requireAuth, async (c) => {
  const authUser = c.get("authUser");
  if (!authUser) {
    return c.json({ error: "Member account required to save bookmarks." }, 400);
  }
  const db = getCommunityDb(c);
  const memberId = await resolveOrProvisionMemberId(db, authUser, true);
  if (memberId === null) {
    return c.json({ error: "Member account required to save bookmarks." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = bookmarkSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid bookmark input." }, 400);
  }

  await db.run(
    `INSERT INTO member_bookmarks (member_id, surah_number, ayah_number, verse_key, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(member_id, verse_key) DO UPDATE SET note = excluded.note`,
    [
      memberId,
      parsed.data.surah_number,
      parsed.data.ayah_number,
      parsed.data.verse_key,
      parsed.data.note,
      db.now(),
    ]
  );

  const bookmarks = await db.all<MemberBookmark>(
    "SELECT id, surah_number, ayah_number, verse_key, note, created_at FROM member_bookmarks WHERE member_id = ? ORDER BY created_at DESC",
    [memberId]
  );

  return c.json({ bookmarks }, 201);
});

communityRoutes.delete("/member/bookmarks/:verseKey", requireAuth, async (c) => {
  const authUser = c.get("authUser");
  if (!authUser) {
    return c.json({ ok: true });
  }
  const db = getCommunityDb(c);
  const memberId = await resolveOrProvisionMemberId(db, authUser, false);
  if (memberId === null) {
    return c.json({ ok: true });
  }
  const verseKey = c.req.param("verseKey");
  await db.run("DELETE FROM member_bookmarks WHERE member_id = ? AND verse_key = ?", [
    memberId,
    verseKey,
  ]);

  return c.json({ ok: true });
});

// GET /api/site-settings/social-links - Public footer social links & contact email
communityRoutes.get("/site-settings/social-links", (c) =>
  withEdgeCache(c, 3600, async () => {
    const db = getCommunityDb(c);
    const socialLinks = await loadSocialLinks(db);
    return c.json({ socialLinks });
  })
);

function normalizeNotificationTimestamp(raw: unknown): string {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? new Date(0).toISOString() : raw.toISOString();
  }
  const str = typeof raw === "string" ? raw.trim() : "";
  if (!str) return new Date(0).toISOString();
  const isoCandidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(str)
    ? `${str.replace(" ", "T")}Z`
    : str;
  const parsed = Date.parse(isoCandidate);
  return Number.isNaN(parsed) ? new Date(0).toISOString() : new Date(parsed).toISOString();
}

function truncateExcerpt(text: string, maxLen = 180): string {
  const clean = stripHtmlFootnotes(text).replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

const PILLAR_LABELS: Record<string, { bn: string; en: string }> = {
  education: { bn: "কুরআন শিক্ষা", en: "Quran Education" },
  service: { bn: "সামাজিক ও মানবকল্যাণ", en: "Social Welfare" },
  dawah: { bn: "দাওয়াহ ও প্রচার", en: "Dawah & Outreach" },
};

// GET /api/notifications - Combined live updates feed (articles, welfare activities, Ayah translations/tafsir)
communityRoutes.get("/notifications", async (c) => {
  const isFresh = c.req.query("fresh") === "1";

  const compute = async () => {
    const communityDb = getCommunityDb(c);
    const d1 = c.env.DB;

    const [articlesRows, activityRows, surahRows, customTransRows, recentTransRows, editedAyahRows, sources] =
      await Promise.all([
        communityDb
          .all<{
            id: number;
            slug: string;
            title: string;
            title_bn: string;
            excerpt: string;
            content: string;
            category: string;
            author_name: string;
            published_at: string | null;
            created_at: string;
            updated_at: string;
          }>(
            `SELECT id, slug, title, title_bn, excerpt, content, category, author_name,
                    published_at, created_at, updated_at
             FROM articles
             WHERE is_published = 1
             ORDER BY COALESCE(updated_at, published_at, created_at) DESC
             LIMIT 25`
          )
          .catch(() => []),
        communityDb
          .all<{
            id: number;
            slug: string;
            title_bn: string;
            title_en: string;
            pillar: string;
            summary_bn: string;
            location_bn: string;
            created_at: string;
            updated_at: string;
          }>(
            `SELECT id, slug, title_bn, title_en, pillar, summary_bn, location_bn,
                    created_at, updated_at
             FROM social_activities
             ORDER BY COALESCE(updated_at, created_at) DESC
             LIMIT 12`
          )
          .catch(() => []),
        d1
          .prepare("SELECT surah_number, name_bengali, name_simple FROM surahs")
          .all<{ surah_number: number; name_bengali: string; name_simple: string }>()
          .then((r) => r.results)
          .catch(() => []),
        d1
          .prepare(
            `SELECT surah_number, ayah_number, verse_key, source_slug, language,
                    translation_text, updated_at
             FROM quran_custom_translations
             WHERE TRIM(translation_text) <> ''
             ORDER BY updated_at DESC
             LIMIT 80`
          )
          .all<{
            surah_number: number;
            ayah_number: number;
            verse_key: string;
            source_slug: string;
            language: string;
            translation_text: string;
            updated_at: string;
          }>()
          .then((r) => r.results)
          .catch(async (err) => {
            if (!isMissingTableError(err)) return [];
            return d1
              .prepare(
                `SELECT surah_number, ayah_number, verse_key, source_slug, language,
                        translation_text, updated_at
                 FROM ayah_translations
                 WHERE source_slug IN ('amilus_bn', 'amilus_en')
                   AND TRIM(translation_text) <> ''
                 ORDER BY updated_at DESC
                 LIMIT 80`
              )
              .all<{
                surah_number: number;
                ayah_number: number;
                verse_key: string;
                source_slug: string;
                language: string;
                translation_text: string;
                updated_at: string;
              }>()
              .then((r) => r.results)
              .catch(() => []);
          }),
        d1
          .prepare(
            `SELECT surah_number, ayah_number, verse_key, source_slug, language,
                    translation_text, updated_at
             FROM ayah_translations
             WHERE updated_at >= ?
               AND TRIM(translation_text) <> ''
             ORDER BY updated_at DESC
             LIMIT 80`
          )
          .bind(STATIC_SURAH_CUTOFF)
          .all<{
            surah_number: number;
            ayah_number: number;
            verse_key: string;
            source_slug: string;
            language: string;
            translation_text: string;
            updated_at: string;
          }>()
          .then((r) => r.results)
          .catch(() => []),
        d1
          .prepare(
            `SELECT surah_number, ayah_number, verse_key, translation_bn, translation_en,
                    tafsir_note_bn, tafsir_note_en, updated_at
             FROM ayahs
             WHERE TRIM(COALESCE(tafsir_note_bn, '')) <> ''
                OR TRIM(COALESCE(tafsir_note_en, '')) <> ''
                OR updated_at >= ?
             ORDER BY updated_at DESC
             LIMIT 50`
          )
          .bind(STATIC_SURAH_CUTOFF)
          .all<{
            surah_number: number;
            ayah_number: number;
            verse_key: string;
            translation_bn: string;
            translation_en: string;
            tafsir_note_bn: string;
            tafsir_note_en: string;
            updated_at: string;
          }>()
          .then((r) => r.results)
          .catch(() => []),
        loadActiveTranslationSources(d1).catch(() => []),
      ]);

    const surahMap = new Map(surahRows.map((s) => [s.surah_number, s]));
    const sourceMap = new Map(sources.map((s) => [s.slug, s]));
    const postItems: SiteNotificationItem[] = [];

    for (const rawArticle of articlesRows) {
      const a = normalizeArticleRecord(rawArticle as unknown as import("../../shared/types").Article);
      const publishedIso = normalizeNotificationTimestamp(a.published_at || a.created_at);
      const updatedIso = normalizeNotificationTimestamp(a.updated_at || a.published_at || a.created_at);
      const isEdit = Date.parse(updatedIso) - Date.parse(publishedIso) > 5 * 60 * 1000;
      const autoExcerpt = a.excerpt?.trim() || buildAutoExcerpt(a.content);

      postItems.push({
        id: `article:${a.slug}`,
        kind: "post",
        action: isEdit ? "edit" : "new",
        title_bn: a.title_bn?.trim() || a.title,
        title_en: a.title?.trim() || a.title_bn,
        subtitle_bn: `${a.category || "প্রবন্ধ"} • ${a.author_name || "আমিলুস সালিহাত"}`,
        subtitle_en: `${a.category || "Article"} • ${a.author_name || "Amilus Salihat"}`,
        excerpt_bn: truncateExcerpt(autoExcerpt),
        excerpt_en: truncateExcerpt(autoExcerpt),
        url: `/articles/${encodeURIComponent(a.slug)}`,
        timestamp: updatedIso,
      });
    }

    for (const act of activityRows) {
      const pillarLabel = PILLAR_LABELS[act.pillar] ?? { bn: "সামাজিক কার্যক্রম", en: "Welfare Activity" };
      const timestamp = normalizeNotificationTimestamp(act.updated_at || act.created_at);
      postItems.push({
        id: `activity:${act.slug || act.id}`,
        kind: "post",
        action: "activity",
        title_bn: act.title_bn,
        title_en: act.title_en || act.title_bn,
        subtitle_bn: `${pillarLabel.bn} • ${act.location_bn || "আমিলুস সালিহাত"}`,
        subtitle_en: `${pillarLabel.en} • Amilus Salihat`,
        excerpt_bn: truncateExcerpt(act.summary_bn),
        excerpt_en: truncateExcerpt(act.summary_bn),
        url: `/activities?pillar=${encodeURIComponent(act.pillar)}`,
        timestamp,
      });
    }

    // Group Ayah translation & tafsir updates per verse_key
    interface GroupedAyahUpdate {
      surahNumber: number;
      ayahNumber: number;
      verseKey: string;
      layersBn: string[];
      layersEn: string[];
      hasCustom: boolean;
      hasEdit: boolean;
      previewBn: string;
      previewEn: string;
      timestampMs: number;
      timestampIso: string;
    }

    const ayahGroups = new Map<string, GroupedAyahUpdate>();
    const ensureGroup = (surahNumber: number, ayahNumber: number, verseKey: string): GroupedAyahUpdate => {
      let group = ayahGroups.get(verseKey);
      if (!group) {
        group = {
          surahNumber,
          ayahNumber,
          verseKey,
          layersBn: [],
          layersEn: [],
          hasCustom: false,
          hasEdit: false,
          previewBn: "",
          previewEn: "",
          timestampMs: 0,
          timestampIso: new Date(0).toISOString(),
        };
        ayahGroups.set(verseKey, group);
      }
      return group;
    };

    const addLayer = (group: GroupedAyahUpdate, labelBn: string, labelEn: string) => {
      if (!group.layersBn.includes(labelBn)) group.layersBn.push(labelBn);
      if (!group.layersEn.includes(labelEn)) group.layersEn.push(labelEn);
    };

    const updateTimestamp = (group: GroupedAyahUpdate, rawTs: string) => {
      const iso = normalizeNotificationTimestamp(rawTs);
      const ms = Date.parse(iso);
      if (ms >= group.timestampMs) {
        group.timestampMs = ms;
        group.timestampIso = iso;
      }
    };

    const formatSourceLayer = (slug: string, lang: string): { bn: string; en: string } => {
      if (slug === "amilus_bn") {
        return { bn: "আমিলুস সালিহাত (বাং)", en: "Amilus Salihat (Bn)" };
      }
      if (slug === "amilus_en") {
        return { bn: "আমিলুস সালিহাত (En)", en: "Amilus Salihat (En)" };
      }
      const src = sourceMap.get(slug);
      if (src) {
        const suffix = lang === "en" ? "(En)" : "(বাং)";
        const suffixEn = lang === "en" ? "(En)" : "(Bn)";
        return {
          bn: `${src.name_bn} ${suffix}`,
          en: `${src.name_en} ${suffixEn}`,
        };
      }
      return { bn: slug, en: slug };
    };

    for (const row of customTransRows) {
      const group = ensureGroup(row.surah_number, row.ayah_number, row.verse_key);
      group.hasCustom = true;
      const label = formatSourceLayer(row.source_slug, row.language);
      addLayer(group, label.bn, label.en);
      if (row.language === "bn" && !group.previewBn) {
        group.previewBn = truncateExcerpt(row.translation_text);
      } else if (row.language === "en" && !group.previewEn) {
        group.previewEn = truncateExcerpt(row.translation_text);
      }
      updateTimestamp(group, row.updated_at);
    }

    for (const row of recentTransRows) {
      const group = ensureGroup(row.surah_number, row.ayah_number, row.verse_key);
      if (row.source_slug === "amilus_bn" || row.source_slug === "amilus_en") {
        group.hasCustom = true;
      } else {
        group.hasEdit = true;
      }
      const label = formatSourceLayer(row.source_slug, row.language);
      addLayer(group, label.bn, label.en);
      if (row.language === "bn" && !group.previewBn) {
        group.previewBn = truncateExcerpt(row.translation_text);
      } else if (row.language === "en" && !group.previewEn) {
        group.previewEn = truncateExcerpt(row.translation_text);
      }
      updateTimestamp(group, row.updated_at);
    }

    for (const row of editedAyahRows) {
      const group = ensureGroup(row.surah_number, row.ayah_number, row.verse_key);
      const hasTafsir = Boolean(row.tafsir_note_bn?.trim() || row.tafsir_note_en?.trim());
      if (row.updated_at >= STATIC_SURAH_CUTOFF) {
        group.hasEdit = true;
      } else if (hasTafsir && !group.hasCustom) {
        group.hasCustom = true;
      }
      if (hasTafsir) {
        addLayer(group, "আমিলুস সালিহাত তাফসীর", "Amilus Salihat Tafsir");
      } else if (row.updated_at >= STATIC_SURAH_CUTOFF) {
        addLayer(group, "আয়াত পাঠ ও অনুবাদ", "Ayah Text & Translation");
      }
      if (!group.previewBn) {
        group.previewBn = truncateExcerpt(row.tafsir_note_bn || row.translation_bn || row.translation_en);
      }
      if (!group.previewEn) {
        group.previewEn = truncateExcerpt(row.tafsir_note_en || row.translation_en || row.translation_bn);
      }
      updateTimestamp(group, row.updated_at);
    }

    const ayahItems: SiteNotificationItem[] = Array.from(ayahGroups.values())
      .filter((g) => g.layersBn.length > 0 && (g.previewBn || g.previewEn))
      .sort((a, b) => b.timestampMs - a.timestampMs)
      .slice(0, 30)
      .map((g) => {
        const surah = surahMap.get(g.surahNumber);
        const surahBn = surah?.name_bengali || `সূরা ${toBengaliDigits(g.surahNumber)}`;
        const surahEn = surah?.name_simple || `Surah ${g.surahNumber}`;
        const verseBn = `${toBengaliDigits(g.surahNumber)}:${toBengaliDigits(g.ayahNumber)}`;
        const verseEn = `${g.surahNumber}:${g.ayahNumber}`;
        return {
          id: `ayah:${g.verseKey}`,
          kind: "ayah",
          action: g.hasEdit ? "edit" : "new",
          title_bn: `সূরা ${surahBn} (${verseBn})`,
          title_en: `Surah ${surahEn} (${verseEn})`,
          subtitle_bn: g.layersBn.slice(0, 4).join(" • "),
          subtitle_en: g.layersEn.slice(0, 4).join(" • "),
          excerpt_bn: g.previewBn || g.previewEn,
          excerpt_en: g.previewEn || g.previewBn,
          url: `/surah/${g.surahNumber}?ayah=${g.ayahNumber}#ayah-${g.ayahNumber}`,
          timestamp: g.timestampIso,
        };
      });

    const merged = [...postItems, ...ayahItems]
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
      .slice(0, 50);

    const payload: NotificationsFeedResponse = {
      items: merged,
      counts: {
        all: merged.length,
        posts: merged.filter((item) => item.kind === "post").length,
        ayahs: merged.filter((item) => item.kind === "ayah").length,
      },
      syncedAt: new Date().toISOString(),
    };

    const res = c.json(payload);
    if (isFresh) {
      res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    }
    return res;
  };

  if (isFresh) {
    return compute();
  }
  return withEdgeCache(c, 120, compute);
});

const translateBatchSchema = z.object({
  items: z
    .array(
      z.object({
        text: z.string().max(150000),
        format: z.enum(["text", "html"]).optional().default("text"),
      })
    )
    .min(1)
    .max(60),
});

// POST /api/translate - Cached Bengali -> English translation for live articles, categories & Tafsir
communityRoutes.post("/translate", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = translateBatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid translation request." }, 400);
  }

  const totalChars = parsed.data.items.reduce((sum, item) => sum + item.text.length, 0);
  if (totalChars > 200000) {
    return c.json({ error: "Translation batch payload too large." }, 400);
  }

  const translations = await translateBatchBnToEn(parsed.data.items);
  return c.json({ translations });
});
