import type { Context } from "hono";
import postgres, { type Sql } from "postgres";

export interface HybridDb {
  readonly isPostgres: boolean;
  readonly ilike: "ILIKE" | "LIKE";
  now(): string;
  maxExpr(a: string, b: string): string;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  first<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number; lastRowId: number | null }>;
  insertReturningId(sql: string, params?: unknown[]): Promise<number>;
  close(): Promise<void>;
}

const PG_CIRCUIT_COOLDOWN_MS = 30_000;
let pgCircuitOpenUntil = 0;

export function isPgCircuitOpen(): boolean {
  return Date.now() < pgCircuitOpenUntil;
}

export function markPgUnhealthy(): void {
  pgCircuitOpenUntil = Date.now() + PG_CIRCUIT_COOLDOWN_MS;
}

export function markPgHealthy(): void {
  pgCircuitOpenUntil = 0;
}

export function resetPgCircuitForTests(): void {
  pgCircuitOpenUntil = 0;
}

/**
 * Distinguishes transient/infrastructure Postgres outages (fail over cleanly to D1 Secondary)
 * from deterministic schema/data constraint errors (such as unique email/slug collisions).
 */
export function isPgAvailabilityError(err: unknown): boolean {
  const errObj = err && typeof err === "object" ? (err as { code?: unknown; message?: unknown }) : null;
  const code = typeof errObj?.code === "string" ? errObj.code.toUpperCase() : "";
  // Deterministic application constraint, data, and schema/DDL errors must bubble up cleanly
  // (never poison the 30s circuit breaker or bypass table auto-bootstrap handlers).
  if (
    code.startsWith("22") ||
    code.startsWith("23") ||
    code.startsWith("42")
  ) {
    return false;
  }
  if (
    code.startsWith("08") || // Connection exception
    code.startsWith("53") || // Insufficient resources (too many connections / disk / memory)
    code.startsWith("57") || // Operator intervention / shutdown
    code === "ECONNREFUSED" ||
    code === "ECONNRESET" ||
    code === "ETIMEDOUT" ||
    code === "ENOTFOUND" ||
    code === "CONNECTION_CLOSED" ||
    code === "CONNECTION_ENDED" ||
    code === "CONNECT_TIMEOUT"
  ) {
    return true;
  }

  const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  if (
    msg.includes("duplicate key") ||
    msg.includes("unique constraint") ||
    msg.includes("does not exist") ||
    msg.includes("syntax error")
  ) {
    return false;
  }
  return (
    msg.includes("econnrefused") ||
    msg.includes("econnreset") ||
    msg.includes("etimedout") ||
    msg.includes("enotfound") ||
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("connection") ||
    msg.includes("hyperdrive") ||
    msg.includes("too many clients") ||
    msg.includes("remaining connection slots") ||
    msg.includes("terminating") ||
    msg.includes("shutting down") ||
    msg.includes("read-only") ||
    msg.includes("network") ||
    msg.includes("fetch failed")
  );
}

/**
 * Translates PostgreSQL-flavored query fragments back into valid SQLite D1 SQL
 * when failing over from Supabase Primary to D1 Secondary.
 */
export function normalizeSqlForD1(sql: string): string {
  return sql
    .replace(/\bILIKE\b/gi, "LIKE")
    .replace(/\bGREATEST\s*\(/gi, "MAX(")
    .replace(/\s+RETURNING\s+id\s*;?\s*$/i, "");
}

const MIRROR_SECONDARY_TABLES = new Set([
  "members",
  "password_reset_tokens",
  "member_bookmarks",
  "subscribers",
  "articles",
  "article_taxonomies",
  "article_comments",
  "custom_pages",
  "donation_funds",
  "social_activities",
  "donations",
  "volunteers",
  "site_settings",
]);

function extractSqlMutationTarget(sql: string): string | null {
  const match = sql.match(
    /^\s*(?:INSERT(?:\s+OR\s+(?:IGNORE|REPLACE))?\s+INTO|UPDATE|DELETE\s+FROM)\s+([a-zA-Z0-9_]+)/i
  );
  return match ? match[1].toLowerCase() : null;
}

function shouldMirrorMutationToSecondary(sql: string): boolean {
  const table = extractSqlMutationTarget(sql);
  return table !== null && MIRROR_SECONDARY_TABLES.has(table);
}

export function buildMirrorInsertWithId(
  sql: string,
  insertedId: number,
  params: unknown[]
): { sql: string; params: unknown[] } | null {
  if (!Number.isInteger(insertedId) || insertedId <= 0) {
    return { sql: normalizeSqlForD1(sql), params };
  }
  const cleanSql = normalizeSqlForD1(sql);
  const match = cleanSql.match(
    /^(\s*INSERT\s+INTO\s+[a-zA-Z0-9_]+\s*\()([^)]+)(\)\s*VALUES\s*\()([\s\S]*)$/i
  );
  if (!match) return { sql: cleanSql, params };

  const [, prefix, colsRaw, valuesMid, rest] = match;
  const colNames = colsRaw.split(",").map((c) => c.trim().toLowerCase());
  if (colNames.includes("id")) {
    return { sql: cleanSql, params };
  }

  const hasOnConflict = /\bON\s+CONFLICT\b/i.test(rest);
  const insertPrefix = hasOnConflict ? prefix : prefix.replace(/INSERT\s+INTO/i, "INSERT OR IGNORE INTO");
  return {
    sql: `${insertPrefix}id, ${colsRaw}${valuesMid}?, ${rest}`,
    params: [insertedId, ...params],
  };
}

/**
 * Replaces unquoted SQLite `?` bind markers with PostgreSQL `$1`, `$2`, ... markers,
 * skipping any `?` inside single-quoted string literals (`'...'` with `''` escapes).
 */
export function convertQuestionPlaceholders(sql: string): string {
  let out = "";
  let paramIndex = 1;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += sql[i + 1];
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (ch === "?" && !inSingleQuote) {
      out += `$${paramIndex++}`;
    } else {
      out += ch;
    }
  }

  return out;
}

function sanitizeParams(params: unknown[]): postgres.ParameterOrJSON<never>[] {
  return params.map((p) => (p === undefined ? null : p)) as postgres.ParameterOrJSON<never>[];
}

function isDummyLocalHyperdrive(conn: string): boolean {
  return !conn || conn.includes("/vitest") || conn.includes("vitest:vitest@");
}

export function isHybridPostgresEnabled(env: Env): boolean {
  if (env.HYBRID_POSTGRES_ENABLED !== "true") return false;
  const conn = env.HYPERDRIVE?.connectionString ?? "";
  return !isDummyLocalHyperdrive(conn);
}

export function createPostgresClient(connectionString: string): Sql {
  return postgres(connectionString, {
    max: 5,
    fetch_types: false,
    connect_timeout: 8,
    idle_timeout: 20,
    types: {
      int8: {
        to: 20,
        from: [20],
        serialize: (v: unknown) => String(v),
        parse: (v: string) => Number(v),
      },
      numeric: {
        to: 1700,
        from: [1700],
        serialize: (v: unknown) => String(v),
        parse: (v: string) => Number(v),
      },
    },
  }) as unknown as Sql;
}

export class D1HybridDb implements HybridDb {
  readonly isPostgres = false;
  readonly ilike = "LIKE" as const;

  constructor(private readonly db: D1Database) {}

  now(): string {
    return new Date().toISOString();
  }

  maxExpr(a: string, b: string): string {
    return `MAX(${a}, ${b})`;
  }

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const bound = params.map((p) => (p === undefined ? null : p));
    const res = await this.db.prepare(sql).bind(...bound).all<T>();
    return res.results;
  }

  async first<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T | null> {
    const bound = params.map((p) => (p === undefined ? null : p));
    return (await this.db.prepare(sql).bind(...bound).first<T>()) ?? null;
  }

  async run(
    sql: string,
    params: unknown[] = []
  ): Promise<{ changes: number; lastRowId: number | null }> {
    const bound = params.map((p) => (p === undefined ? null : p));
    const res = await this.db.prepare(sql).bind(...bound).run();
    return {
      changes: Number(res.meta.changes ?? 0),
      lastRowId: res.meta.last_row_id !== undefined ? Number(res.meta.last_row_id) : null,
    };
  }

  async insertReturningId(sql: string, params: unknown[] = []): Promise<number> {
    const res = await this.run(sql, params);
    return res.lastRowId ?? 0;
  }

  async close(): Promise<void> {
    // D1 binding is platform-managed
  }
}

export class PostgresHybridDb implements HybridDb {
  readonly isPostgres = true;
  readonly ilike = "ILIKE" as const;

  constructor(private readonly sqlClient: Sql) {}

  now(): string {
    return new Date().toISOString();
  }

  maxExpr(a: string, b: string): string {
    return `GREATEST(${a}, ${b})`;
  }

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const pgSql = convertQuestionPlaceholders(sql);
    const rows = await this.sqlClient.unsafe<T[]>(pgSql, sanitizeParams(params));
    return Array.from(rows);
  }

  async first<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T | null> {
    const rows = await this.all<T>(sql, params);
    return rows[0] ?? null;
  }

  async run(
    sql: string,
    params: unknown[] = []
  ): Promise<{ changes: number; lastRowId: number | null }> {
    const pgSql = convertQuestionPlaceholders(sql);
    const rows = await this.sqlClient.unsafe<Array<{ id?: number }>>(pgSql, sanitizeParams(params));
    const lastRowId =
      rows.length > 0 && rows[0] && typeof rows[0].id === "number" ? Number(rows[0].id) : null;
    return {
      changes: Number(rows.count ?? rows.length ?? 0),
      lastRowId,
    };
  }

  async insertReturningId(sql: string, params: unknown[] = []): Promise<number> {
    const trimmed = sql.trim().replace(/;+$/, "");
    const returningSql = /\bRETURNING\b/i.test(trimmed) ? trimmed : `${trimmed} RETURNING id`;
    const rows = await this.all<{ id: number }>(returningSql, params);
    return Number(rows[0]?.id ?? 0);
  }

  async close(): Promise<void> {
    await this.sqlClient.end({ timeout: 2 });
  }
}

/**
 * Primary/Secondary HybridDb: routes all reads and writes to Supabase PostgreSQL Primary first,
 * asynchronously replicates durable community mutations to D1 Secondary (in background waitUntil),
 * and seamlessly fails over to D1 Secondary on transient Postgres connectivity/capacity errors.
 */
export class ResilientHybridDb implements HybridDb {
  constructor(
    private readonly primaryPg: HybridDb,
    private readonly secondaryD1: HybridDb | null,
    private readonly waitUntil?: (promise: Promise<unknown>) => void
  ) {}

  get isPostgres(): boolean {
    return !isPgCircuitOpen();
  }

  get ilike(): "ILIKE" | "LIKE" {
    return this.isPostgres ? "ILIKE" : "LIKE";
  }

  now(): string {
    return new Date().toISOString();
  }

  maxExpr(a: string, b: string): string {
    return this.isPostgres ? `GREATEST(${a}, ${b})` : `MAX(${a}, ${b})`;
  }

  private scheduleSecondaryMirror(taskFactory: () => Promise<unknown>): void {
    if (!this.secondaryD1 || !this.waitUntil) return;
    this.waitUntil(
      taskFactory().catch(() => {
        // Non-fatal: secondary replication never impacts primary Supabase response
      })
    );
  }

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    if (!this.isPostgres && this.secondaryD1) {
      return this.secondaryD1.all<T>(normalizeSqlForD1(sql), params);
    }
    try {
      const res = await this.primaryPg.all<T>(sql, params);
      markPgHealthy();
      return res;
    } catch (err) {
      if (!this.secondaryD1 || !isPgAvailabilityError(err)) {
        throw err;
      }
      markPgUnhealthy();
      console.warn(
        JSON.stringify({
          level: "warn",
          message: "supabase primary read failed; falling back to d1 secondary",
          error: err instanceof Error ? err.message : String(err),
        })
      );
      return this.secondaryD1.all<T>(normalizeSqlForD1(sql), params);
    }
  }

  async first<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T | null> {
    if (!this.isPostgres && this.secondaryD1) {
      return this.secondaryD1.first<T>(normalizeSqlForD1(sql), params);
    }
    try {
      const res = await this.primaryPg.first<T>(sql, params);
      markPgHealthy();
      return res;
    } catch (err) {
      if (!this.secondaryD1 || !isPgAvailabilityError(err)) {
        throw err;
      }
      markPgUnhealthy();
      console.warn(
        JSON.stringify({
          level: "warn",
          message: "supabase primary first() failed; falling back to d1 secondary",
          error: err instanceof Error ? err.message : String(err),
        })
      );
      return this.secondaryD1.first<T>(normalizeSqlForD1(sql), params);
    }
  }

  async run(
    sql: string,
    params: unknown[] = []
  ): Promise<{ changes: number; lastRowId: number | null }> {
    if (!this.isPostgres && this.secondaryD1) {
      return this.secondaryD1.run(normalizeSqlForD1(sql), params);
    }
    try {
      const res = await this.primaryPg.run(sql, params);
      markPgHealthy();
      if (shouldMirrorMutationToSecondary(sql)) {
        this.scheduleSecondaryMirror(() =>
          this.secondaryD1!.run(normalizeSqlForD1(sql), params)
        );
      }
      return res;
    } catch (err) {
      if (!this.secondaryD1 || !isPgAvailabilityError(err)) {
        throw err;
      }
      markPgUnhealthy();
      console.warn(
        JSON.stringify({
          level: "warn",
          message: "supabase primary write failed; falling back to d1 secondary",
          error: err instanceof Error ? err.message : String(err),
        })
      );
      return this.secondaryD1.run(normalizeSqlForD1(sql), params);
    }
  }

  async insertReturningId(sql: string, params: unknown[] = []): Promise<number> {
    if (!this.isPostgres && this.secondaryD1) {
      return this.secondaryD1.insertReturningId(normalizeSqlForD1(sql), params);
    }
    try {
      const newId = await this.primaryPg.insertReturningId(sql, params);
      markPgHealthy();
      if (shouldMirrorMutationToSecondary(sql)) {
        const mirrored = buildMirrorInsertWithId(sql, newId, params);
        if (mirrored) {
          this.scheduleSecondaryMirror(() =>
            this.secondaryD1!.run(mirrored.sql, mirrored.params)
          );
        }
      }
      return newId;
    } catch (err) {
      if (!this.secondaryD1 || !isPgAvailabilityError(err)) {
        throw err;
      }
      markPgUnhealthy();
      console.warn(
        JSON.stringify({
          level: "warn",
          message: "supabase primary insert failed; falling back to d1 secondary",
          error: err instanceof Error ? err.message : String(err),
        })
      );
      return this.secondaryD1.insertReturningId(normalizeSqlForD1(sql), params);
    }
  }

  async close(): Promise<void> {
    await this.primaryPg.close();
  }
}

function getSafeWaitUntil<E extends { Bindings: Env }>(
  c: Context<E>
): ((p: Promise<unknown>) => void) | undefined {
  try {
    const ctx = c.executionCtx;
    return (p) => ctx.waitUntil(p.catch(() => {}));
  } catch {
    return undefined;
  }
}

/**
 * Returns a request-scoped HybridDb with Supabase PostgreSQL as Primary (via Hyperdrive)
 * and D1 SQLite as automatic Secondary failover + background replica, or D1 directly in local tests.
 */
export function getCommunityDb<E extends { Bindings: Env; Variables: { hybridPgSql?: Sql | null } }>(
  c: Context<E>
): HybridDb {
  const d1Db = new D1HybridDb(c.env.DB);
  if (!isHybridPostgresEnabled(c.env)) {
    return d1Db;
  }

  let sqlClient = c.get("hybridPgSql");
  if (!sqlClient) {
    sqlClient = createPostgresClient(c.env.HYPERDRIVE.connectionString);
    c.set("hybridPgSql", sqlClient);
  }
  return new ResilientHybridDb(new PostgresHybridDb(sqlClient), d1Db, getSafeWaitUntil(c));
}

/**
 * Standalone HybridDb creator (caller must `await db.close()` in a `finally` block).
 */
export function openStandaloneCommunityDb(env: Env): HybridDb {
  const d1Db = new D1HybridDb(env.DB);
  if (!isHybridPostgresEnabled(env)) {
    return d1Db;
  }
  return new ResilientHybridDb(
    new PostgresHybridDb(createPostgresClient(env.HYPERDRIVE.connectionString)),
    d1Db
  );
}

/**
 * Opens a direct PostgreSQL client over Hyperdrive regardless of `HYBRID_POSTGRES_ENABLED`,
 * used for zero-downtime pre-cutover schema bootstrap & D1-to-Supabase data migration.
 */
export function openHyperdrivePostgresDirect(env: Env): HybridDb | null {
  const conn = env.HYPERDRIVE?.connectionString ?? "";
  if (isDummyLocalHyperdrive(conn)) {
    return null;
  }
  return new PostgresHybridDb(createPostgresClient(conn));
}

export async function closeRequestHybridDb<
  E extends { Variables: { hybridPgSql?: Sql | null } },
>(c: Context<E>): Promise<void> {
  const sqlClient = c.get("hybridPgSql");
  if (sqlClient) {
    c.set("hybridPgSql", null);
    try {
      await sqlClient.end({ timeout: 2 });
    } catch {
      // Ignore cleanup errors on request exit
    }
  }
}
