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
    prepare: false,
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

class D1HybridDb implements HybridDb {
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

class PostgresHybridDb implements HybridDb {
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
 * Returns a request-scoped HybridDb targeting Supabase PostgreSQL (via Hyperdrive)
 * in production, or D1 SQLite when running local/Vitest without Hyperdrive.
 */
export function getCommunityDb<E extends { Bindings: Env; Variables: { hybridPgSql?: Sql | null } }>(
  c: Context<E>
): HybridDb {
  if (!isHybridPostgresEnabled(c.env)) {
    return new D1HybridDb(c.env.DB);
  }

  let sqlClient = c.get("hybridPgSql");
  if (!sqlClient) {
    sqlClient = createPostgresClient(c.env.HYPERDRIVE.connectionString);
    c.set("hybridPgSql", sqlClient);
  }
  return new PostgresHybridDb(sqlClient);
}

/**
 * Standalone HybridDb creator (caller must `await db.close()` in a `finally` block).
 */
export function openStandaloneCommunityDb(env: Env): HybridDb {
  if (!isHybridPostgresEnabled(env)) {
    return new D1HybridDb(env.DB);
  }
  return new PostgresHybridDb(createPostgresClient(env.HYPERDRIVE.connectionString));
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
