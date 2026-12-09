import { Pool, PoolClient } from 'pg';
import { env } from '../config/env.js';

let pgPool: Pool | null = null;

export function getPgPool(): Pool | null {
  if (!env.supabaseDbUrl) return null;
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: env.supabaseDbUrl,
      ssl: env.supabaseDbUrl.includes('localhost') || env.supabaseDbUrl.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 8000,
    });
    pgPool.on('error', (err) => {
      console.error('PostgreSQL pool idle client error:', err.message);
    });
  }
  return pgPool;
}

export async function closePgPool(): Promise<void> {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
}

export async function testPostgresConnection(): Promise<{
  connected: boolean;
  serverTime?: string;
  error?: string;
}> {
  const pool = getPgPool();
  if (!pool) {
    return { connected: false, error: 'SUPABASE_DB_URL / DATABASE_URL not configured' };
  }
  try {
    const res = await pool.query<{ now: string }>('SELECT NOW()::text as now');
    return { connected: true, serverTime: res.rows[0]?.now };
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : 'PostgreSQL connection failed',
    };
  }
}

/**
 * Converts SQLite-style `?` placeholders to PostgreSQL `$1, $2, ...` outside single-quoted literals.
 */
export function toPgPlaceholders(sql: string): string {
  let index = 0;
  let inSingleQuote = false;
  let out = '';

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      index += 1;
      out += `$${index}`;
    } else {
      out += ch;
    }
  }
  return out;
}

export type PgQueryable = Pool | PoolClient;
