import { randomUUID } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import { env } from '../config/env.js';
import { getDb } from './index.js';
import { PgQueryable, getPgPool, toPgPlaceholders } from './pgClient.js';

export interface DbExecutor {
  queryAll<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<{ changes: number }>;
}

export function isPostgresActive(): boolean {
  return env.appMode === 'live' && Boolean(env.supabaseDbUrl);
}

export const dbSql = {
  boolParam(val: boolean): boolean | number {
    return isPostgresActive() ? Boolean(val) : val ? 1 : 0;
  },
  boolLit(val: boolean): string {
    return isPostgresActive() ? (val ? 'TRUE' : 'FALSE') : val ? '1' : '0';
  },
  rolesAgg(column = 'ur.role'): string {
    return isPostgresActive() ? `STRING_AGG(${column}::text, ',')` : `GROUP_CONCAT(${column})`;
  },
  greatestZero(expr: string): string {
    return isPostgresActive() ? `GREATEST(0, ${expr})` : `MAX(0, ${expr})`;
  },
  newId(): string {
    return randomUUID();
  },
  now(): string {
    return new Date().toISOString();
  },
};

function makePgExecutor(conn: PgQueryable): DbExecutor {
  return {
    async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const res = await conn.query(toPgPlaceholders(sql), params);
      return res.rows as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const res = await conn.query(toPgPlaceholders(sql), params);
      return (res.rows[0] as T) || null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const res = await conn.query(toPgPlaceholders(sql), params);
      return { changes: res.rowCount ?? 0 };
    },
  };
}

function makeSqliteExecutor(): DbExecutor {
  const store = getDb();
  return {
    async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      return store.db.prepare(sql).all(...(params as SQLInputValue[])) as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const row = store.db.prepare(sql).get(...(params as SQLInputValue[])) as T | undefined;
      return row ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const info = store.db.prepare(sql).run(...(params as SQLInputValue[]));
      return { changes: Number(info.changes ?? 0) };
    },
  };
}

export const dbClient: DbExecutor & {
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
} = {
  async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    if (isPostgresActive()) {
      const pool = getPgPool()!;
      return makePgExecutor(pool).queryAll<T>(sql, params);
    }
    return makeSqliteExecutor().queryAll<T>(sql, params);
  },

  async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    if (isPostgresActive()) {
      const pool = getPgPool()!;
      return makePgExecutor(pool).queryOne<T>(sql, params);
    }
    return makeSqliteExecutor().queryOne<T>(sql, params);
  },

  async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
    if (isPostgresActive()) {
      const pool = getPgPool()!;
      return makePgExecutor(pool).execute(sql, params);
    }
    return makeSqliteExecutor().execute(sql, params);
  },

  async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    if (isPostgresActive()) {
      const pool = getPgPool()!;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(makePgExecutor(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const store = getDb();
    const sqliteExec = makeSqliteExecutor();
    store.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(sqliteExec);
      store.db.exec('COMMIT');
      return result;
    } catch (err) {
      store.db.exec('ROLLBACK');
      throw err;
    }
  },
};
