import { Hono } from "hono";
import { z } from "zod";
import type { MemberBookmark, UserPersonalSettings } from "../../shared/types";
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
import { loadSocialLinks } from "../lib/site-store";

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
