import { type Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { AuthProvidersStatus, MemberRole } from "../../shared/types";
import {
  type AppEnv,
  PASSWORD_RESET_TTL_MINUTES,
  createSession,
  getMemberProfileForSession,
  issuePasswordResetToken,
  requireAuth,
  resolveCanonicalBaseUrl,
  resolveCookieSecurity,
  resolveOrProvisionMemberId,
  resolveSessionSecret,
  runWithAuthExtendedSchema,
  sanitizeSafeRedirectPath,
  setNoStoreAuthHeaders,
} from "../lib/auth";
import {
  base64UrlToUtf8,
  generateOpaqueToken,
  hashPassword,
  sha256Base64Url,
  sha256Hex,
  signHmacSha256,
  timingSafeStringEqual,
  utf8ToBase64Url,
  verifyHmacSha256,
  verifyPassword,
} from "../lib/crypto";
import { getCommunityDb } from "../lib/hybrid-db";
import { getEmailProviderStatus, sendPasswordResetEmail } from "../lib/mailer";

export const authRoutes = new Hono<AppEnv>();

const OAUTH_STATE_COOKIE_NAME = "amilus_oauth_state";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

interface OAuthStatePayload {
  nonce: string;
  verifier: string;
  next: string;
  exp: number;
}

const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, "Invalid reset token.").max(256),
  new_password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be at most 128 characters."),
});

const changePasswordSchema = z.object({
  current_password: z.string().max(128).optional().default(""),
  new_password: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128, "New password must be at most 128 characters."),
});

function getGoogleOAuthCredentials(env: Env): { clientId: string; clientSecret: string } | null {
  const clientId = (env.GOOGLE_CLIENT_ID ?? "").trim();
  const clientSecret = (env.GOOGLE_CLIENT_SECRET ?? "").trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

async function encodeOAuthStateCookie(secret: string, payload: OAuthStatePayload): Promise<string> {
  const encodedBody = utf8ToBase64Url(JSON.stringify(payload));
  const sig = await signHmacSha256(`g1.${encodedBody}`, secret);
  return `g1.${encodedBody}.${sig}`;
}

async function decodeOAuthStateCookie(
  rawCookie: string | undefined,
  secret: string
): Promise<OAuthStatePayload | null> {
  if (!rawCookie) return null;
  const parts = rawCookie.split(".");
  if (parts.length !== 3 || parts[0] !== "g1") return null;
  const valid = await verifyHmacSha256(`${parts[0]}.${parts[1]}`, parts[2], secret);
  if (!valid) return null;

  try {
    const parsed = JSON.parse(base64UrlToUtf8(parts[1])) as Partial<OAuthStatePayload>;
    if (
      typeof parsed.nonce !== "string" ||
      typeof parsed.verifier !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      nonce: parsed.nonce,
      verifier: parsed.verifier,
      next: sanitizeSafeRedirectPath(parsed.next, "/profile"),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function clearOAuthStateCookie(c: Context<AppEnv>): void {
  setCookie(c, OAUTH_STATE_COOKIE_NAME, "", {
    httpOnly: true,
    secure: resolveCookieSecurity(c),
    sameSite: "Lax",
    path: "/api/auth/google",
    maxAge: 0,
    expires: new Date(0),
  });
}

function buildOAuthErrorRedirect(nextPath: string, errorCode: string): string {
  if (nextPath === "/admin") {
    return `/admin?oauth_error=${encodeURIComponent(errorCode)}`;
  }
  const params = new URLSearchParams({
    auth: "login",
    oauth_error: errorCode,
  });
  if (nextPath && nextPath !== "/profile") {
    params.set("next", nextPath);
  }
  return `/get-involved?${params.toString()}`;
}

// GET /api/auth/providers - Expose configured external auth & password-reset delivery capabilities
authRoutes.get("/auth/providers", (c) => {
  setNoStoreAuthHeaders(c);
  const google = getGoogleOAuthCredentials(c.env);
  const emailStatus = getEmailProviderStatus(c.env);
  const payload: AuthProvidersStatus = {
    googleEnabled: Boolean(google),
    emailResetEnabled: emailStatus.enabled,
    emailProvider: emailStatus.provider,
  };
  return c.json(payload);
});

// GET /api/auth/google/start - Initiate Google OAuth 2.0 Authorization Code + PKCE flow
authRoutes.get("/auth/google/start", async (c) => {
  setNoStoreAuthHeaders(c);
  const nextPath = sanitizeSafeRedirectPath(c.req.query("next"), "/profile");
  const creds = getGoogleOAuthCredentials(c.env);

  if (!creds) {
    return c.redirect(buildOAuthErrorRedirect(nextPath, "google_not_configured"), 302);
  }

  const nonce = generateOpaqueToken(24);
  const verifier = generateOpaqueToken(32);
  const challenge = await sha256Base64Url(verifier);
  const secret = resolveSessionSecret(c.env);
  const signedCookie = await encodeOAuthStateCookie(secret, {
    nonce,
    verifier,
    next: nextPath,
    exp: Date.now() + OAUTH_STATE_TTL_MS,
  });

  setCookie(c, OAUTH_STATE_COOKIE_NAME, signedCookie, {
    httpOnly: true,
    secure: resolveCookieSecurity(c),
    sameSite: "Lax",
    path: "/api/auth/google",
    maxAge: Math.floor(OAUTH_STATE_TTL_MS / 1000),
  });

  const baseUrl = resolveCanonicalBaseUrl(c);
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", creds.clientId);
  authUrl.searchParams.set("redirect_uri", `${baseUrl}/api/auth/google/callback`);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", nonce);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  return c.redirect(authUrl.toString(), 302);
});

// GET /api/auth/google/callback - Exchange authorization code, link/provision member, set HttpOnly session
authRoutes.get("/auth/google/callback", async (c) => {
  setNoStoreAuthHeaders(c);
  const rawStateCookie = getCookie(c, OAUTH_STATE_COOKIE_NAME);
  clearOAuthStateCookie(c);

  const secret = resolveSessionSecret(c.env);
  const decodedState = await decodeOAuthStateCookie(rawStateCookie, secret);
  const nextPath = decodedState?.next ?? "/profile";

  const googleErr = (c.req.query("error") ?? "").trim();
  if (googleErr) {
    const code = googleErr === "access_denied" ? "access_denied" : "google_error";
    return c.redirect(buildOAuthErrorRedirect(nextPath, code), 302);
  }

  const code = (c.req.query("code") ?? "").trim();
  const stateParam = (c.req.query("state") ?? "").trim();
  if (!code || !stateParam || !decodedState) {
    return c.redirect(buildOAuthErrorRedirect(nextPath, "invalid_state"), 302);
  }

  const stateMatches = await timingSafeStringEqual(stateParam, decodedState.nonce);
  if (!stateMatches) {
    return c.redirect(buildOAuthErrorRedirect(nextPath, "invalid_state"), 302);
  }

  const creds = getGoogleOAuthCredentials(c.env);
  if (!creds) {
    return c.redirect(buildOAuthErrorRedirect(nextPath, "google_not_configured"), 302);
  }

  const baseUrl = resolveCanonicalBaseUrl(c);
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri: `${baseUrl}/api/auth/google/callback`,
      grant_type: "authorization_code",
      code_verifier: decodedState.verifier,
    }).toString(),
  }).catch(() => null);

  if (!tokenRes || !tokenRes.ok) {
    return c.redirect(buildOAuthErrorRedirect(nextPath, "token_exchange_failed"), 302);
  }

  const tokenData = (await tokenRes.json().catch(() => null)) as {
    access_token?: string;
  } | null;
  const accessToken = tokenData?.access_token?.trim();
  if (!accessToken) {
    return c.redirect(buildOAuthErrorRedirect(nextPath, "token_exchange_failed"), 302);
  }

  const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  }).catch(() => null);

  if (!userInfoRes || !userInfoRes.ok) {
    return c.redirect(buildOAuthErrorRedirect(nextPath, "userinfo_failed"), 302);
  }

  const profile = (await userInfoRes.json().catch(() => null)) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  } | null;

  const googleSub = (profile?.sub ?? "").trim();
  const emailLower = (profile?.email ?? "").trim().toLowerCase();
  const emailVerified = profile?.email_verified === true;
  if (!googleSub || !emailLower || !emailVerified) {
    return c.redirect(buildOAuthErrorRedirect(nextPath, "email_unverified"), 302);
  }

  const displayName = (profile?.name ?? "").trim() || emailLower.split("@")[0] || "Member";
  const avatarUrl =
    typeof profile?.picture === "string" && profile.picture.startsWith("https://")
      ? profile.picture.slice(0, 500)
      : "";

  const db = getCommunityDb(c);
  const nowIso = db.now();
  const envAdminEmail = (c.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const isEnvAdmin = Boolean(envAdminEmail && emailLower === envAdminEmail);

  const member = await runWithAuthExtendedSchema(db, async () => {
    const existing = await db.first<{
      id: number;
      email: string;
      full_name: string;
      role: MemberRole;
      membership_status: string;
      auth_provider?: string;
      google_sub?: string | null;
    }>(
      `SELECT id, email, full_name, role, membership_status, auth_provider, google_sub
       FROM members
       WHERE google_sub = ? OR lower(email) = ?
       ORDER BY CASE WHEN google_sub = ? THEN 0 ELSE 1 END
       LIMIT 1`,
      [googleSub, emailLower, googleSub]
    );

    if (existing) {
      if (existing.membership_status === "suspended") {
        return { suspended: true as const };
      }
      const effectiveRole: MemberRole =
        isEnvAdmin || existing.role === "admin"
          ? "admin"
          : existing.role === "author"
            ? "author"
            : "member";
      const effectiveName = existing.full_name?.trim() ? existing.full_name : displayName;
      await db.run(
        `UPDATE members
         SET google_sub = ?,
             avatar_url = CASE WHEN ? != '' THEN ? ELSE avatar_url END,
             email_verified = 1,
             role = ?,
             full_name = ?,
             last_login_at = ?,
             updated_at = ?
         WHERE id = ?`,
        [
          googleSub,
          avatarUrl,
          avatarUrl,
          effectiveRole,
          effectiveName,
          nowIso,
          nowIso,
          existing.id,
        ]
      );
      return {
        suspended: false as const,
        memberId: existing.id,
        email: existing.email,
        fullName: effectiveName,
        role: effectiveRole,
      };
    }

    const effectiveRole: MemberRole = isEnvAdmin ? "admin" : "member";
    const placeholderHash = `__google_oauth__:${generateOpaqueToken(16)}`;
    const newId = await db.insertReturningId(
      `INSERT INTO members (
         email, full_name, password_hash, role, membership_tier, membership_status,
         auth_provider, google_sub, avatar_url, email_verified, last_login_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'active', 'google', ?, ?, 1, ?, ?, ?)`,
      [
        emailLower,
        displayName,
        placeholderHash,
        effectiveRole,
        isEnvAdmin ? "patron" : "free",
        googleSub,
        avatarUrl,
        nowIso,
        nowIso,
        nowIso,
      ]
    );
    return {
      suspended: false as const,
      memberId: newId,
      email: emailLower,
      fullName: displayName,
      role: effectiveRole,
    };
  });

  if (member.suspended) {
    return c.redirect(buildOAuthErrorRedirect(nextPath, "account_suspended"), 302);
  }

  await createSession(c, {
    memberId: member.memberId,
    email: member.email,
    fullName: member.fullName,
    role: member.role,
  });

  return c.redirect(nextPath, 302);
});

// POST /api/auth/forgot-password - Request a single-use 15-minute password reset link via email
authRoutes.post("/auth/forgot-password", async (c) => {
  setNoStoreAuthHeaders(c);
  const body = await c.req.json().catch(() => null);
  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Valid email is required." }, 400);
  }

  const emailStatus = getEmailProviderStatus(c.env);
  if (!emailStatus.enabled) {
    return c.json(
      {
        error:
          "পাসওয়ার্ড রিসেট ইমেইল সার্ভিস এখনো কনফিগার করা হয়নি। অনুগ্রহ করে অ্যাডমিনের সহায়তায় রিসেট লিংক সংগ্রহ করুন।",
        code: "EMAIL_NOT_CONFIGURED",
      },
      503
    );
  }

  const emailLower = parsed.data.email.toLowerCase();
  const db = getCommunityDb(c);
  const envAdminEmail = (c.env.ADMIN_EMAIL ?? "").trim().toLowerCase();

  let member = await db.first<{
    id: number;
    email: string;
    full_name: string;
    membership_status: string;
  }>(
    `SELECT id, email, full_name, membership_status
     FROM members
     WHERE lower(email) = ?
     LIMIT 1`,
    [emailLower]
  );

  if (!member && envAdminEmail && emailLower === envAdminEmail) {
    const provisionedId = await resolveOrProvisionMemberId(
      db,
      { memberId: null, email: emailLower, fullName: "আমিলুস সালিহাত Admin", role: "admin" },
      true
    );
    if (provisionedId !== null) {
      member = {
        id: provisionedId,
        email: emailLower,
        full_name: "আমিলুস সালিহাত Admin",
        membership_status: "active",
      };
    }
  }

  const genericMessage =
    "আপনার ইমেইলটি নিবন্ধিত থাকলে পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে। অনুগ্রহ করে ইনবক্স ও স্প্যাম ফোল্ডার চেক করুন।";

  if (!member || member.membership_status === "suspended") {
    return c.json({ ok: true, message: genericMessage });
  }

  // Lightweight per-email flood guard (max 3 issued reset emails per 10 minutes)
  const tenMinutesAgoIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const recentCountRow = await runWithAuthExtendedSchema(db, () =>
    db.first<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt
       FROM password_reset_tokens
       WHERE lower(email) = ? AND created_at >= ?`,
      [emailLower, tenMinutesAgoIso]
    )
  );
  if (Number(recentCountRow?.cnt ?? 0) >= 3) {
    return c.json({ ok: true, message: genericMessage });
  }

  const { rawToken } = await issuePasswordResetToken(db, {
    memberId: member.id,
    email: member.email,
    ttlMinutes: PASSWORD_RESET_TTL_MINUTES,
  });

  const baseUrl = resolveCanonicalBaseUrl(c);
  const resetUrl = `${baseUrl}/get-involved?auth=reset&token=${encodeURIComponent(rawToken)}`;

  const sendRes = await sendPasswordResetEmail(c.env, {
    to: member.email,
    fullName: member.full_name,
    resetUrl,
    expiresMinutes: PASSWORD_RESET_TTL_MINUTES,
  });

  if (!sendRes.sent) {
    const tokenHash = await sha256Hex(rawToken);
    await db
      .run("DELETE FROM password_reset_tokens WHERE token_hash = ?", [tokenHash])
      .catch(() => {});
    return c.json(
      {
        error:
          "এই মুহূর্তে পাসওয়ার্ড রিসেট ইমেইল পাঠানো সম্ভব হয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।",
      },
      502
    );
  }

  return c.json({ ok: true, message: genericMessage });
});

// GET /api/auth/reset-password/verify - Validate token before user types a new password
authRoutes.get("/auth/reset-password/verify", async (c) => {
  setNoStoreAuthHeaders(c);
  const rawToken = (c.req.query("token") ?? "").trim();
  if (rawToken.length < 16) {
    return c.json({ valid: false, reason: "invalid" }, 400);
  }

  const db = getCommunityDb(c);
  const tokenHash = await sha256Hex(rawToken);
  const row = await runWithAuthExtendedSchema(db, () =>
    db.first<{
      email: string;
      expires_at: string;
      used_at: string | null;
    }>(
      `SELECT email, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = ?
       LIMIT 1`,
      [tokenHash]
    )
  );

  if (!row) {
    return c.json({ valid: false, reason: "invalid" }, 404);
  }
  if (row.used_at) {
    return c.json({ valid: false, reason: "used" }, 410);
  }
  if (Date.parse(row.expires_at) <= Date.now()) {
    return c.json({ valid: false, reason: "expired" }, 410);
  }

  return c.json({ valid: true, expiresAt: row.expires_at });
});

// POST /api/auth/reset-password - Redeem single-use token, update password, revoke prior sessions, sign in
authRoutes.post("/auth/reset-password", async (c) => {
  setNoStoreAuthHeaders(c);
  const body = await c.req.json().catch(() => null);
  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Valid reset token and password are required." },
      400
    );
  }

  const db = getCommunityDb(c);
  const tokenHash = await sha256Hex(parsed.data.token);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const tokenRow = await runWithAuthExtendedSchema(db, () =>
    db.first<{
      id: number;
      member_id: number | null;
      email: string;
      expires_at: string;
      used_at: string | null;
    }>(
      `SELECT id, member_id, email, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = ?
       LIMIT 1`,
      [tokenHash]
    )
  );

  if (!tokenRow || tokenRow.used_at || Date.parse(tokenRow.expires_at) <= nowMs) {
    return c.json(
      {
        error:
          "পাসওয়ার্ড রিসেট লিংকটি অবৈধ অথবা এর মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে নতুন লিংক সংগ্রহ করুন।",
      },
      400
    );
  }

  const claimRes = await db.run(
    "UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL",
    [nowIso, tokenRow.id]
  );
  if (claimRes.changes === 0) {
    return c.json(
      { error: "এই পাসওয়ার্ড রিসেট লিংকটি ইতিমধ্যেই ব্যবহৃত হয়ে গেছে।" },
      400
    );
  }

  const emailLower = tokenRow.email.toLowerCase();
  const memberRow =
    tokenRow.member_id !== null
      ? await db.first<{
          id: number;
          email: string;
          full_name: string;
          role: MemberRole;
          membership_status: string;
        }>(
          "SELECT id, email, full_name, role, membership_status FROM members WHERE id = ? LIMIT 1",
          [tokenRow.member_id]
        )
      : await db.first<{
          id: number;
          email: string;
          full_name: string;
          role: MemberRole;
          membership_status: string;
        }>(
          "SELECT id, email, full_name, role, membership_status FROM members WHERE lower(email) = ? LIMIT 1",
          [emailLower]
        );

  if (!memberRow || memberRow.membership_status === "suspended") {
    return c.json({ error: "Account not eligible for password reset." }, 403);
  }

  const newHash = await hashPassword(parsed.data.new_password);
  const resetUpdatedAt = new Date(nowMs).toISOString();

  await db.run(
    `UPDATE members
     SET password_hash = ?,
         password_updated_at = ?,
         email_verified = 1,
         last_login_at = ?,
         updated_at = ?
     WHERE id = ?`,
    [newHash, resetUpdatedAt, resetUpdatedAt, resetUpdatedAt, memberRow.id]
  );

  await db
    .run("UPDATE password_reset_tokens SET used_at = ? WHERE lower(email) = ? AND used_at IS NULL", [
      resetUpdatedAt,
      memberRow.email.toLowerCase(),
    ])
    .catch(() => {});

  await db.run("DELETE FROM sessions WHERE member_id = ?", [memberRow.id]).catch(() => {});

  const issuedAtMs = nowMs + 10;
  await createSession(
    c,
    {
      memberId: memberRow.id,
      email: memberRow.email,
      fullName: memberRow.full_name,
      role: memberRow.role,
    },
    issuedAtMs
  );

  const user = await getMemberProfileForSession(db, {
    sessionIdHash: "",
    memberId: memberRow.id,
    email: memberRow.email,
    fullName: memberRow.full_name,
    role: memberRow.role,
    issuedAtMs,
  });

  return c.json({
    ok: true,
    message: "আপনার পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে এবং আপনি সাইন-ইন করেছেন।",
    user,
  });
});

// POST /api/auth/change-password - Authenticated password change (or initial password setup for Google users)
authRoutes.post("/auth/change-password", requireAuth, async (c) => {
  setNoStoreAuthHeaders(c);
  const authUser = c.get("authUser");
  if (!authUser) {
    return c.json({ error: "Authentication required." }, 401);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Please provide a valid new password." },
      400
    );
  }

  const db = getCommunityDb(c);
  const memberId = await resolveOrProvisionMemberId(db, authUser, authUser.role === "admin");
  if (memberId === null) {
    return c.json({ error: "Account not found." }, 404);
  }

  const memberRow = await runWithAuthExtendedSchema(db, () =>
    db.first<{
      id: number;
      email: string;
      full_name: string;
      role: MemberRole;
      password_hash: string;
    }>(
      "SELECT id, email, full_name, role, password_hash FROM members WHERE id = ? LIMIT 1",
      [memberId]
    )
  );

  if (!memberRow) {
    return c.json({ error: "Account not found." }, 404);
  }

  const hasLocalPassword = Boolean(
    memberRow.password_hash && !memberRow.password_hash.startsWith("__")
  );
  const isEnvAdminPlaceholder =
    memberRow.role === "admin" &&
    memberRow.password_hash === "__env_admin__" &&
    Boolean((c.env.ADMIN_PASSWORD ?? "").trim());

  if (hasLocalPassword || isEnvAdminPlaceholder) {
    const currentPass = parsed.data.current_password;
    if (!currentPass) {
      return c.json({ error: "বর্তমান পাসওয়ার্ড প্রদান করুন। (Current password required.)" }, 400);
    }
    const currentValid = hasLocalPassword
      ? await verifyPassword(currentPass, memberRow.password_hash)
      : await timingSafeStringEqual(currentPass, c.env.ADMIN_PASSWORD ?? "");
    if (!currentValid) {
      return c.json({ error: "বর্তমান পাসওয়ার্ড সঠিক নয়। (Current password is incorrect.)" }, 403);
    }
  }

  const nowMs = Date.now();
  const updatedIso = new Date(nowMs).toISOString();
  const newHash = await hashPassword(parsed.data.new_password);

  await runWithAuthExtendedSchema(db, () =>
    db.run(
      `UPDATE members
       SET password_hash = ?,
           password_updated_at = ?,
           updated_at = ?
       WHERE id = ?`,
      [newHash, updatedIso, updatedIso, memberRow.id]
    )
  );

  await db.run("DELETE FROM sessions WHERE member_id = ?", [memberRow.id]).catch(() => {});

  const issuedAtMs = nowMs + 10;
  await createSession(
    c,
    {
      memberId: memberRow.id,
      email: memberRow.email,
      fullName: memberRow.full_name,
      role: memberRow.role,
    },
    issuedAtMs
  );

  const user = await getMemberProfileForSession(db, {
    sessionIdHash: "",
    memberId: memberRow.id,
    email: memberRow.email,
    fullName: memberRow.full_name,
    role: memberRow.role,
    issuedAtMs,
  });

  return c.json({
    ok: true,
    message: hasLocalPassword || isEnvAdminPlaceholder
      ? "পাসওয়ার্ড সফলভাবে আপডেট হয়েছে।"
      : "ইমেইল লগইনের জন্য পাসওয়ার্ড সফলভাবে সেট করা হয়েছে।",
    user,
  });
});
