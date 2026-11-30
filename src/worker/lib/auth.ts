import type { Context, Next } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { MemberProfile, MemberRole } from "../../shared/types";
import { generateOpaqueToken, sha256Hex } from "./crypto";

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

export async function createSession(
  c: Context<AppEnv>,
  user: { memberId: number | null; email: string; fullName: string; role: MemberRole }
): Promise<void> {
  const rawToken = generateOpaqueToken(32);
  const secretSalt = c.env.SESSION_SECRET ?? "";
  const sessionIdHash = await sha256Hex(`${rawToken}:${secretSalt}`);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();

  await c.env.DB.prepare(
    `INSERT INTO sessions (id, member_id, email, full_name, role, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(sessionIdHash, user.memberId, user.email, user.fullName, user.role, expiresAt)
    .run();

  const isHttps = new URL(c.req.url).protocol === "https:";
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession(c: Context<AppEnv>): Promise<void> {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (rawToken) {
    const secretSalt = c.env.SESSION_SECRET ?? "";
    const sessionIdHash = await sha256Hex(`${rawToken}:${secretSalt}`);
    await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionIdHash).run();
  }
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
}

export async function attachSessionMiddleware(c: Context<AppEnv>, next: Next): Promise<void> {
  c.set("authUser", null);
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);

  if (rawToken) {
    const secretSalt = c.env.SESSION_SECRET ?? "";
    const sessionIdHash = await sha256Hex(`${rawToken}:${secretSalt}`);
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
      await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(row.id).run();
      deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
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

export async function getMemberProfileForSession(
  db: D1Database,
  session: AuthSession
): Promise<MemberProfile> {
  if (session.memberId !== null) {
    const member = await db
      .prepare(
        `SELECT id, email, full_name, role, membership_tier, membership_status,
                billing_provider, bio, preferred_reading_mode, last_login_at, created_at
         FROM members WHERE id = ?`
      )
      .bind(session.memberId)
      .first<MemberProfile>();

    if (member) return member;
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
  };
}
