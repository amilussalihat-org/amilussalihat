import type { CommentMathChallenge } from "../../shared/types";
import { bengaliDigitsToAscii } from "../../shared/transliteration";
import { resolveSessionSecret } from "./auth";
import {
  base64UrlToUtf8,
  generateOpaqueToken,
  signHmacSha256,
  utf8ToBase64Url,
  verifyHmacSha256,
} from "./crypto";
import { isMissingTableError } from "./quran-hydrator";
import type { HybridDb } from "./hybrid-db";

const CHALLENGE_PREFIX = "mc1";
const CHALLENGE_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface SignedMathPayload {
  a: number;
  b: number;
  exp: number;
  nonce: string;
}

export function isD1QuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /daily\s+row\s+(?:read|write)\s+limit|read\s+limit|write\s+limit|quota|code:\s*7500/i.test(
    msg
  );
}

/**
 * Ensures `article_comments` exists in D1 if migration 0008 has not been applied manually yet.
 */
export async function ensureCommentsTable(db: HybridDb): Promise<void> {
  if (db.isPostgres) return;
  await db.run(
    `CREATE TABLE IF NOT EXISTS article_comments (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
       author_name TEXT NOT NULL,
       author_email TEXT NOT NULL DEFAULT '',
       member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
       body TEXT NOT NULL,
       status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending', 'hidden')),
       challenge_nonce TEXT UNIQUE,
       created_at TEXT NOT NULL DEFAULT (datetime('now'))
     )`
  );

  await db.run(
    `CREATE INDEX IF NOT EXISTS idx_article_comments_article_status
     ON article_comments(article_id, status, created_at DESC, id DESC)`
  );
}

export async function runWithCommentsTable<T>(
  db: HybridDb,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isMissingTableError(err)) throw err;
    await ensureCommentsTable(db);
    return await fn();
  }
}

function randomInt1To9(): number {
  const buf = new Uint8Array(1);
  let val = 255;
  while (val >= 252) {
    crypto.getRandomValues(buf);
    val = buf[0];
  }
  return (val % 9) + 1;
}

/**
 * Issues a signed single-use addition challenge (two integers from 1 to 9).
 */
export async function issueMathChallenge(env: Env): Promise<CommentMathChallenge> {
  const a = randomInt1To9();
  const b = randomInt1To9();
  const payload: SignedMathPayload = {
    a,
    b,
    exp: Date.now() + CHALLENGE_TTL_MS,
    nonce: generateOpaqueToken(12),
  };

  const encoded = utf8ToBase64Url(JSON.stringify(payload));
  const unsigned = `${CHALLENGE_PREFIX}.${encoded}`;
  const sig = await signHmacSha256(unsigned, resolveSessionSecret(env));
  return {
    a,
    b,
    token: `${unsigned}.${sig}`,
  };
}

export async function verifyMathChallenge(
  env: Env,
  token: string,
  rawAnswer: string | number
): Promise<
  | { valid: true; nonce: string }
  | { valid: false; reason: "invalid_token" | "expired" | "wrong_answer" }
> {
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== CHALLENGE_PREFIX) {
    return { valid: false, reason: "invalid_token" };
  }

  const unsigned = `${parts[0]}.${parts[1]}`;
  const sigValid = await verifyHmacSha256(unsigned, parts[2], resolveSessionSecret(env));
  if (!sigValid) {
    return { valid: false, reason: "invalid_token" };
  }

  let payload: SignedMathPayload;
  try {
    payload = JSON.parse(base64UrlToUtf8(parts[1])) as SignedMathPayload;
  } catch {
    return { valid: false, reason: "invalid_token" };
  }

  if (
    !payload ||
    !Number.isInteger(payload.a) ||
    !Number.isInteger(payload.b) ||
    payload.a < 1 ||
    payload.a > 9 ||
    payload.b < 1 ||
    payload.b > 9 ||
    typeof payload.exp !== "number" ||
    typeof payload.nonce !== "string" ||
    payload.nonce.length < 8
  ) {
    return { valid: false, reason: "invalid_token" };
  }

  if (payload.exp <= Date.now()) {
    return { valid: false, reason: "expired" };
  }

  const normalized = bengaliDigitsToAscii(String(rawAnswer)).trim();
  if (!/^\d{1,3}$/.test(normalized)) {
    return { valid: false, reason: "wrong_answer" };
  }

  const parsedAnswer = Number.parseInt(normalized, 10);
  if (parsedAnswer !== payload.a + payload.b) {
    return { valid: false, reason: "wrong_answer" };
  }

  return { valid: true, nonce: payload.nonce };
}
