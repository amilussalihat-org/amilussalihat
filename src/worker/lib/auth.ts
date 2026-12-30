import type { Context, Next } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { Sql } from "postgres";
import type { MemberProfile, MemberRole } from "../../shared/types";
import { parsePersonalSettingsJson } from "../../shared/personal-settings";
import { getCommunityDb, type HybridDb } from "./hybrid-db";
import {
  base64UrlToUtf8,
  generateOpaqueToken,
  sha256Hex,
  signHmacSha256,
  utf8ToBase64Url,
  verifyHmacSha256,
} from "./crypto";

export const SESSION_COOKIE_NAME = "amilus_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

export interface AuthSession {
  sessionIdHash: string;
  memberId: number | null;
  email: string;
  fullName: string;
  role: MemberRole;
  issuedAtMs: number;
}

export interface AppEnv {
  Bindings: Env;
  Variables: {
    authUser: AuthSession | null;
    hybridPgSql?: Sql | null;
  };
}

interface SignedSessionPayload {
  sid: string;
  mid: number | null;
  em: string;
  fn: string;
  rl: MemberRole;
  iat?: number;
  exp: number;
}

export function resolveSessionSecret(env: Env): string {
  const configured = (env.SESSION_SECRET ?? "").trim();
  if (configured) return configured;
  const fallback = (env.ADMIN_PASSWORD ?? "").trim();
  return fallback ? `amilus-derived-${fallback}` : "amilus-dev-fallback-secret-key";
}

export function resolveCookieSecurity(c: Context<AppEnv>): boolean {
  try {
    const url = new URL(c.req.url);
    return url.protocol === "https:" || c.req.header("x-forwarded-proto") === "https";
  } catch {
    return false;
  }
}

export function setNoStoreAuthHeaders(c: Context<AppEnv>): void {
  c.header("Cache-Control", "no-store, no-cache, must-revalidate, private");
  c.header("Pragma", "no-cache");
  c.header("Vary", "Cookie");
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  const isHttps = resolveCookieSecurity(c);
  setCookie(c, SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}

export function sanitizeSafeRedirectPath(
  raw: string | null | undefined,
  fallback = "/profile"
): string {
  const clean = (raw ?? "").trim();
  if (!clean.startsWith("/") || clean.startsWith("//") || clean.includes("\\") || clean.length > 500) {
    return fallback;
  }
  return clean;
}

export function resolveCanonicalBaseUrl(c: Context<AppEnv>): string {
  try {
    const reqUrl = new URL(c.req.url);
    const host = reqUrl.hostname.toLowerCase();
    if (host === "www.amilussalihat.org" || host === "amilussalihat.org") {
      return "https://www.amilussalihat.org";
    }
    return reqUrl.origin;
  } catch {
    return (c.env.APP_URL || "https://www.amilussalihat.org").replace(/\/+$/, "");
  }
}

async function encodeSignedToken(
  secret: string,
  payload: SignedSessionPayload
): Promise<string> {
  const encodedBody = utf8ToBase64Url(JSON.stringify(payload));
  const signingInput = `v1.${encodedBody}`;
  const sig = await signHmacSha256(signingInput, secret);
  return `${signingInput}.${sig}`;
}

async function decodeSignedToken(
  token: string,
  secret: string
): Promise<SignedSessionPayload | null> {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const signingInput = `${parts[0]}.${parts[1]}`;
  const valid = await verifyHmacSha256(signingInput, parts[2], secret);
  if (!valid) return null;

  try {
    const parsed = JSON.parse(base64UrlToUtf8(parts[1])) as Partial<SignedSessionPayload>;
    if (
      typeof parsed.sid !== "string" ||
      typeof parsed.em !== "string" ||
      typeof parsed.exp !== "number" ||
      (parsed.rl !== "member" && parsed.rl !== "author" && parsed.rl !== "admin") ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      sid: parsed.sid,
      mid: typeof parsed.mid === "number" ? parsed.mid : null,
      em: parsed.em,
      fn: typeof parsed.fn === "string" ? parsed.fn : "",
      rl: parsed.rl,
      iat: typeof parsed.iat === "number" ? parsed.iat : 0,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export async function createSession(
  c: Context<AppEnv>,
  user: { memberId: number | null; email: string; fullName: string; role: MemberRole },
  issuedAtMs = Date.now()
): Promise<void> {
  const sid = generateOpaqueToken(16);
  const secret = resolveSessionSecret(c.env);
  const expiresMs = issuedAtMs + SESSION_TTL_SECONDS * 1000;
  const signedToken = await encodeSignedToken(secret, {
    sid,
    mid: user.memberId,
    em: user.email,
    fn: user.fullName,
    rl: user.role,
    iat: issuedAtMs,
    exp: expiresMs,
  });

  const isHttps = resolveCookieSecurity(c);
  setCookie(c, SESSION_COOKIE_NAME, signedToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });

  // Best-effort session audit log in active community DB (never block sign-in on transient errors)
  try {
    const db = getCommunityDb(c);
    const sessionIdHash = await sha256Hex(`${sid}:${secret}`);
    await db.run(
      `INSERT INTO sessions (id, member_id, email, full_name, role, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        sessionIdHash,
        user.memberId,
        user.email,
        user.fullName,
        user.role,
        new Date(expiresMs).toISOString(),
        db.now(),
      ]
    );
  } catch {
    // Stateless HMAC cookie already authenticates user cleanly without session row write
  }
}

export async function destroySession(c: Context<AppEnv>): Promise<void> {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  clearSessionCookie(c);
  setNoStoreAuthHeaders(c);

  if (rawToken) {
    try {
      const db = getCommunityDb(c);
      const secret = resolveSessionSecret(c.env);
      const signed = await decodeSignedToken(rawToken, secret);
      const sessionKey = signed ? signed.sid : rawToken;
      const sessionIdHash = await sha256Hex(`${sessionKey}:${secret}`);
      await db.run("DELETE FROM sessions WHERE id = ?", [sessionIdHash]);
    } catch {
      // Ignore network/quota failures so cookie revocation always returns 200 OK
    }
  }
}

export async function attachSessionMiddleware(c: Context<AppEnv>, next: Next): Promise<void> {
  c.set("authUser", null);
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);

  if (rawToken) {
    const secret = resolveSessionSecret(c.env);

    // 1. Primary path: verify HMAC-SHA256 signed stateless token (zero D1 writes needed)
    if (rawToken.startsWith("v1.")) {
      const decoded = await decodeSignedToken(rawToken, secret);
      if (decoded) {
        c.set("authUser", {
          sessionIdHash: decoded.sid,
          memberId: decoded.mid,
          email: decoded.em,
          fullName: decoded.fn,
          role: decoded.rl,
          issuedAtMs: decoded.iat ?? 0,
        });
      } else {
        clearSessionCookie(c);
      }
    } else {
      // 2. Legacy opaque cookie fallback (read-only lookup in sessions)
      const db = getCommunityDb(c);
      const legacySecret = c.env.SESSION_SECRET ?? "";
      const sessionIdHash = await sha256Hex(`${rawToken}:${legacySecret}`);
      const row = await db.first<{
        id: string;
        member_id: number | null;
        email: string;
        full_name: string;
        role: MemberRole;
        expires_at: string;
        created_at?: string;
      }>(
        `SELECT id, member_id, email, full_name, role, expires_at, created_at
         FROM sessions
         WHERE id = ?`,
        [sessionIdHash]
      );

      if (row && Date.parse(row.expires_at) > Date.now()) {
        const parsedCreated = row.created_at ? Date.parse(row.created_at) : 0;
        c.set("authUser", {
          sessionIdHash: row.id,
          memberId: row.member_id,
          email: row.email,
          fullName: row.full_name,
          role: row.role,
          issuedAtMs: Number.isFinite(parsedCreated) ? parsedCreated : 0,
        });
      } else if (row) {
        clearSessionCookie(c);
        try {
          await db.run("DELETE FROM sessions WHERE id = ?", [row.id]);
        } catch {
          // Non-fatal cleanup
        }
      }
    }
  }

  await next();
}

let authExtendedSchemaReadyPg = false;
let authExtendedSchemaReadyD1 = false;

function isMissingAuthSchemaError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  return (
    msg.includes("no such column") ||
    msg.includes("no such table") ||
    msg.includes("does not exist") ||
    msg.includes("42703") ||
    msg.includes("42p01")
  );
}

export async function ensureAuthExtendedSchema(db: HybridDb): Promise<void> {
  if (db.isPostgres ? authExtendedSchemaReadyPg : authExtendedSchemaReadyD1) {
    return;
  }

  if (db.isPostgres) {
    const pgStmts = [
      `ALTER TABLE members ADD COLUMN IF NOT EXISTS personal_settings_json TEXT NOT NULL DEFAULT '{}'`,
      `ALTER TABLE members ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'email'`,
      `ALTER TABLE members ADD COLUMN IF NOT EXISTS google_sub TEXT DEFAULT NULL`,
      `ALTER TABLE members ADD COLUMN IF NOT EXISTS avatar_url TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE members ADD COLUMN IF NOT EXISTS email_verified INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE members ADD COLUMN IF NOT EXISTS password_updated_at TEXT DEFAULT NULL`,
      `CREATE INDEX IF NOT EXISTS idx_members_google_sub ON members(google_sub)`,
      `CREATE TABLE IF NOT EXISTS password_reset_tokens (
         id BIGSERIAL PRIMARY KEY,
         member_id BIGINT REFERENCES members(id) ON DELETE CASCADE,
         email TEXT NOT NULL,
         token_hash TEXT NOT NULL UNIQUE,
         expires_at TEXT NOT NULL,
         used_at TEXT DEFAULT NULL,
         created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
       )`,
      `CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_email ON password_reset_tokens(lower(email), created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires ON password_reset_tokens(expires_at)`,
      `ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY`,
    ];
    for (const stmt of pgStmts) {
      await db.run(stmt);
    }
    authExtendedSchemaReadyPg = true;
    return;
  }

  const alterColumns = [
    `ALTER TABLE members ADD COLUMN personal_settings_json TEXT NOT NULL DEFAULT '{}'`,
    `ALTER TABLE members ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'email'`,
    `ALTER TABLE members ADD COLUMN google_sub TEXT DEFAULT NULL`,
    `ALTER TABLE members ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE members ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE members ADD COLUMN password_updated_at TEXT DEFAULT NULL`,
  ];
  for (const stmt of alterColumns) {
    try {
      await db.run(stmt);
    } catch (err) {
      const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
      if (!msg.includes("duplicate column")) {
        throw err;
      }
    }
  }
  await db.run(`CREATE INDEX IF NOT EXISTS idx_members_google_sub ON members(google_sub)`);
  await db.run(
    `CREATE TABLE IF NOT EXISTS password_reset_tokens (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       member_id INTEGER REFERENCES members(id) ON DELETE CASCADE,
       email TEXT NOT NULL,
       token_hash TEXT NOT NULL UNIQUE,
       expires_at TEXT NOT NULL,
       used_at TEXT DEFAULT NULL,
       created_at TEXT NOT NULL DEFAULT (datetime('now'))
     )`
  );
  await db.run(
    `CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_email ON password_reset_tokens(lower(email), created_at DESC)`
  );
  await db.run(
    `CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires ON password_reset_tokens(expires_at)`
  );
  authExtendedSchemaReadyD1 = true;
}

export async function runWithAuthExtendedSchema<T>(
  db: HybridDb,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isMissingAuthSchemaError(err)) throw err;
    await ensureAuthExtendedSchema(db);
    return await fn();
  }
}

export function isSessionRevokedByPasswordChange(
  passwordUpdatedAt: string | null | undefined,
  session: AuthSession
): boolean {
  if (!passwordUpdatedAt) return false;
  const updatedMs = Date.parse(passwordUpdatedAt);
  if (!Number.isFinite(updatedMs) || updatedMs <= 0) return false;
  return session.issuedAtMs < updatedMs;
}

async function verifySessionNotRevoked(
  c: Context<AppEnv>,
  user: AuthSession
): Promise<boolean> {
  const db = getCommunityDb(c);
  try {
    const row =
      user.memberId !== null
        ? await db.first<{ password_updated_at?: string | null; membership_status?: string }>(
            "SELECT password_updated_at, membership_status FROM members WHERE id = ? LIMIT 1",
            [user.memberId]
          )
        : await db.first<{ password_updated_at?: string | null; membership_status?: string }>(
            "SELECT password_updated_at, membership_status FROM members WHERE lower(email) = ? LIMIT 1",
            [user.email.toLowerCase()]
          );
    if (!row) return true;
    if (row.membership_status === "suspended") return false;
    return !isSessionRevokedByPasswordChange(row.password_updated_at, user);
  } catch (err) {
    if (isMissingAuthSchemaError(err)) return true;
    throw err;
  }
}

export async function requireAuth(c: Context<AppEnv>, next: Next): Promise<Response | void> {
  const user = c.get("authUser");
  if (!user) {
    return c.json({ error: "Authentication required. Please sign in." }, 401);
  }
  if (!(await verifySessionNotRevoked(c, user))) {
    clearSessionCookie(c);
    c.set("authUser", null);
    return c.json({ error: "Session expired after password update. Please sign in again." }, 401);
  }
  await next();
}

export function isEditorialRole(role: string | null | undefined): role is "author" | "admin" {
  return role === "author" || role === "admin";
}

export async function requireAdmin(c: Context<AppEnv>, next: Next): Promise<Response | void> {
  const user = c.get("authUser");
  if (!user) {
    return c.json({ error: "Admin authentication required." }, 401);
  }
  if (user.role !== "admin") {
    return c.json({ error: "Forbidden: Admin privileges required." }, 403);
  }
  if (!(await verifySessionNotRevoked(c, user))) {
    clearSessionCookie(c);
    c.set("authUser", null);
    return c.json({ error: "Admin session expired after password update. Please sign in again." }, 401);
  }
  await next();
}

export async function requireAuthorOrAdmin(
  c: Context<AppEnv>,
  next: Next
): Promise<Response | void> {
  const user = c.get("authUser");
  if (!user) {
    return c.json({ error: "Authentication required. Please sign in." }, 401);
  }
  if (!(await verifySessionNotRevoked(c, user))) {
    clearSessionCookie(c);
    c.set("authUser", null);
    return c.json({ error: "Session expired after password update. Please sign in again." }, 401);
  }

  // Always check live role from DB so newly granted/revoked Author privilege takes effect immediately
  const db = getCommunityDb(c);
  const resolved = await resolveActiveMemberProfile(db, user);
  if (resolved.revoked || !resolved.user) {
    clearSessionCookie(c);
    c.set("authUser", null);
    return c.json({ error: "Account suspended or unavailable." }, 403);
  }
  if (!isEditorialRole(resolved.user.role)) {
    return c.json(
      { error: "লেখক (Author) বা অ্যাডমিন অনুমতি প্রয়োজন। (Author or Admin privileges required.)" },
      403
    );
  }
  c.set("authUser", {
    ...user,
    memberId: resolved.user.id ?? user.memberId,
    fullName: resolved.user.full_name || user.fullName,
    role: resolved.user.role,
  });
  await next();
}

type MemberProfileDbRow = Omit<MemberProfile, "personal_settings" | "has_password"> & {
  personal_settings_json?: string | null;
  password_hash?: string | null;
  password_updated_at?: string | null;
};

function hasUsableLocalPassword(passwordHash: string | null | undefined): boolean {
  return Boolean(passwordHash && !passwordHash.startsWith("__"));
}

function mapMemberProfileRow(row: MemberProfileDbRow): MemberProfile {
  const { personal_settings_json, password_hash, password_updated_at: _pu, ...rest } = row;
  return {
    ...rest,
    auth_provider: rest.auth_provider || "email",
    avatar_url: rest.avatar_url || "",
    email_verified: Number(rest.email_verified ?? 0),
    has_password: hasUsableLocalPassword(password_hash),
    personal_settings: parsePersonalSettingsJson(personal_settings_json),
  };
}

async function queryMemberRowWithSettings(
  db: HybridDb,
  whereSql: "id = ?" | "email = ?" | "lower(email) = ?",
  bindValue: number | string
): Promise<MemberProfileDbRow | null> {
  try {
    return await db.first<MemberProfileDbRow>(
      `SELECT id, email, full_name, role, membership_tier, membership_status,
              billing_provider, bio, preferred_reading_mode, personal_settings_json,
              auth_provider, avatar_url, email_verified, password_hash, password_updated_at,
              last_login_at, created_at
       FROM members WHERE ${whereSql} LIMIT 1`,
      [bindValue]
    );
  } catch (err) {
    if (!isMissingAuthSchemaError(err)) {
      throw err;
    }
    try {
      return await db.first<MemberProfileDbRow>(
        `SELECT id, email, full_name, role, membership_tier, membership_status,
                billing_provider, bio, preferred_reading_mode, personal_settings_json,
                password_hash, last_login_at, created_at
         FROM members WHERE ${whereSql} LIMIT 1`,
        [bindValue]
      );
    } catch {
      return await db.first<MemberProfileDbRow>(
        `SELECT id, email, full_name, role, membership_tier, membership_status,
                billing_provider, bio, preferred_reading_mode,
                password_hash, last_login_at, created_at
         FROM members WHERE ${whereSql} LIMIT 1`,
        [bindValue]
      );
    }
  }
}

export async function resolveActiveMemberProfile(
  db: HybridDb,
  session: AuthSession
): Promise<{ user: MemberProfile | null; revoked: boolean }> {
  const row =
    session.memberId !== null
      ? (await queryMemberRowWithSettings(db, "id = ?", session.memberId)) ??
        (await queryMemberRowWithSettings(db, "lower(email) = ?", session.email.toLowerCase()))
      : await queryMemberRowWithSettings(db, "lower(email) = ?", session.email.toLowerCase());

  if (row) {
    if (
      row.membership_status === "suspended" ||
      isSessionRevokedByPasswordChange(row.password_updated_at, session)
    ) {
      return { user: null, revoked: true };
    }
    return { user: mapMemberProfileRow(row), revoked: false };
  }

  return {
    user: {
      id: session.memberId,
      email: session.email,
      full_name: session.fullName || "Administrator",
      role: session.role,
      membership_tier: "patron",
      membership_status: "active",
      bio: "Site Administrator",
      preferred_reading_mode: "all",
      auth_provider: "email",
      avatar_url: "",
      email_verified: 0,
      has_password: true,
      personal_settings: {},
    },
    revoked: false,
  };
}

export async function getMemberProfileForSession(
  db: HybridDb,
  session: AuthSession
): Promise<MemberProfile> {
  const resolved = await resolveActiveMemberProfile(db, session);
  if (resolved.user) {
    return resolved.user;
  }
  return {
    id: session.memberId,
    email: session.email,
    full_name: session.fullName || "Administrator",
    role: session.role,
    membership_tier: "patron",
    membership_status: "active",
    bio: "Site Administrator",
    preferred_reading_mode: "all",
    personal_settings: {},
  };
}

export async function resolveOrProvisionMemberId(
  db: HybridDb,
  authUser: { memberId: number | null; email: string; fullName: string; role: MemberRole },
  provisionIfMissing = false
): Promise<number | null> {
  if (authUser.memberId !== null) return authUser.memberId;

  const emailLower = authUser.email.trim().toLowerCase();
  const existing = await db.first<{ id: number }>(
    "SELECT id FROM members WHERE lower(email) = ? LIMIT 1",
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

export const PASSWORD_RESET_TTL_MINUTES = 15;

export async function issuePasswordResetToken(
  db: HybridDb,
  opts: { memberId: number | null; email: string; ttlMinutes?: number }
): Promise<{ rawToken: string; expiresAt: string }> {
  const ttlMinutes = opts.ttlMinutes ?? PASSWORD_RESET_TTL_MINUTES;
  const emailLower = opts.email.trim().toLowerCase();
  const nowIso = db.now();
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();
  const rawToken = generateOpaqueToken(32);
  const tokenHash = await sha256Hex(rawToken);

  await runWithAuthExtendedSchema(db, async () => {
    await db.run(
      "UPDATE password_reset_tokens SET used_at = ? WHERE lower(email) = ? AND used_at IS NULL",
      [nowIso, emailLower]
    );
    await db.run(
      `INSERT INTO password_reset_tokens (member_id, email, token_hash, expires_at, used_at, created_at)
       VALUES (?, ?, ?, ?, NULL, ?)`,
      [opts.memberId, emailLower, tokenHash, expiresAt, nowIso]
    );
  });

  return { rawToken, expiresAt };
}
