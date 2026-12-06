import type { Context, Next } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { MemberProfile, MemberRole } from "../../shared/types";
import { parsePersonalSettingsJson } from "../../shared/personal-settings";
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
}

export interface AppEnv {
  Bindings: Env;
  Variables: {
    authUser: AuthSession | null;
  };
}

interface SignedSessionPayload {
  sid: string;
  mid: number | null;
  em: string;
  fn: string;
  rl: MemberRole;
  exp: number;
}

export function resolveSessionSecret(env: Env): string {
  const configured = (env.SESSION_SECRET ?? "").trim();
  if (configured) return configured;
  const fallback = (env.ADMIN_PASSWORD ?? "").trim();
  return fallback ? `amilus-derived-${fallback}` : "amilus-dev-fallback-secret-key";
}

function resolveCookieSecurity(c: Context<AppEnv>): boolean {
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

function clearSessionCookie(c: Context<AppEnv>): void {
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
      (parsed.rl !== "member" && parsed.rl !== "admin") ||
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
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export async function createSession(
  c: Context<AppEnv>,
  user: { memberId: number | null; email: string; fullName: string; role: MemberRole }
): Promise<void> {
  const sid = generateOpaqueToken(16);
  const secret = resolveSessionSecret(c.env);
  const expiresMs = Date.now() + SESSION_TTL_SECONDS * 1000;
  const signedToken = await encodeSignedToken(secret, {
    sid,
    mid: user.memberId,
    em: user.email,
    fn: user.fullName,
    rl: user.role,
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

  // Best-effort D1 session audit log (never block sign-in if D1 daily write quota is exhausted)
  try {
    const sessionIdHash = await sha256Hex(`${sid}:${secret}`);
    await c.env.DB.prepare(
      `INSERT INTO sessions (id, member_id, email, full_name, role, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(
        sessionIdHash,
        user.memberId,
        user.email,
        user.fullName,
        user.role,
        new Date(expiresMs).toISOString()
      )
      .run();
  } catch {
    // Stateless HMAC cookie already authenticates user cleanly without D1 row write
  }
}

export async function destroySession(c: Context<AppEnv>): Promise<void> {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  clearSessionCookie(c);
  setNoStoreAuthHeaders(c);

  if (rawToken) {
    try {
      const secret = resolveSessionSecret(c.env);
      const signed = await decodeSignedToken(rawToken, secret);
      const sessionKey = signed ? signed.sid : rawToken;
      const sessionIdHash = await sha256Hex(`${sessionKey}:${secret}`);
      await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionIdHash).run();
    } catch {
      // Ignore D1 quota/network failures so cookie revocation always returns 200 OK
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
        });
      } else {
        clearSessionCookie(c);
      }
    } else {
      // 2. Legacy opaque cookie fallback (read-only lookup in D1 sessions)
      const legacySecret = c.env.SESSION_SECRET ?? "";
      const sessionIdHash = await sha256Hex(`${rawToken}:${legacySecret}`);
      const row = await c.env.DB.prepare(
        `SELECT id, member_id, email, full_name, role, expires_at
         FROM sessions
         WHERE id = ?`
      )
        .bind(sessionIdHash)
        .first<{
          id: string;
          member_id: number | null;
          email: string;
          full_name: string;
          role: MemberRole;
          expires_at: string;
        }>();

      if (row && Date.parse(row.expires_at) > Date.now()) {
        c.set("authUser", {
          sessionIdHash: row.id,
          memberId: row.member_id,
          email: row.email,
          fullName: row.full_name,
          role: row.role,
        });
      } else if (row) {
        clearSessionCookie(c);
        try {
          await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(row.id).run();
        } catch {
          // Non-fatal cleanup
        }
      }
    }
  }

  await next();
}

export async function requireAuth(c: Context<AppEnv>, next: Next): Promise<Response | void> {
  const user = c.get("authUser");
  if (!user) {
    return c.json({ error: "Authentication required. Please sign in." }, 401);
  }
  await next();
}

export async function requireAdmin(c: Context<AppEnv>, next: Next): Promise<Response | void> {
  const user = c.get("authUser");
  if (!user) {
    return c.json({ error: "Admin authentication required." }, 401);
  }
  if (user.role !== "admin") {
    return c.json({ error: "Forbidden: Admin privileges required." }, 403);
  }
  await next();
}

type MemberProfileDbRow = Omit<MemberProfile, "personal_settings"> & {
  personal_settings_json?: string | null;
};

function mapMemberProfileRow(row: MemberProfileDbRow): MemberProfile {
  const { personal_settings_json, ...rest } = row;
  return {
    ...rest,
    personal_settings: parsePersonalSettingsJson(personal_settings_json),
  };
}

async function queryMemberRowWithSettings(
  db: D1Database,
  whereSql: "id = ?" | "email = ?",
  bindValue: number | string
): Promise<MemberProfileDbRow | null> {
  try {
    return await db
      .prepare(
        `SELECT id, email, full_name, role, membership_tier, membership_status,
                billing_provider, bio, preferred_reading_mode, personal_settings_json,
                last_login_at, created_at
         FROM members WHERE ${whereSql} LIMIT 1`
      )
      .bind(bindValue)
      .first<MemberProfileDbRow>();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes("personal_settings_json")) {
      throw err;
    }
    return await db
      .prepare(
        `SELECT id, email, full_name, role, membership_tier, membership_status,
                billing_provider, bio, preferred_reading_mode,
                last_login_at, created_at
         FROM members WHERE ${whereSql} LIMIT 1`
      )
      .bind(bindValue)
      .first<MemberProfileDbRow>();
  }
}

export async function getMemberProfileForSession(
  db: D1Database,
  session: AuthSession
): Promise<MemberProfile> {
  if (session.memberId !== null) {
    const member = await queryMemberRowWithSettings(db, "id = ?", session.memberId);
    if (member) return mapMemberProfileRow(member);
  }

  const byEmail = await queryMemberRowWithSettings(db, "email = ?", session.email.toLowerCase());
  if (byEmail) return mapMemberProfileRow(byEmail);

  return {
    id: session.memberId,
    email: session.email,
    fullNameFallback: undefined,
    full_name: session.fullName || "Administrator",
    role: session.role,
    membership_tier: "patron",
    membership_status: "active",
    bio: "Site Administrator",
    preferred_reading_mode: "all",
    personal_settings: {},
  } as MemberProfile;
}
