import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';
import { SqliteDatabase } from './sqliteStore.js';

let sqliteInstance: SqliteDatabase | null = null;
let supabaseAdmin: SupabaseClient | null = null;
let supabasePublic: SupabaseClient | null = null;

export function getDb(customPath?: string): SqliteDatabase {
  if (!sqliteInstance) {
    sqliteInstance = new SqliteDatabase(customPath || env.dbPath);
  }
  return sqliteInstance;
}

export function resetDbForTests(dbPath = ':memory:'): SqliteDatabase {
  sqliteInstance = new SqliteDatabase(dbPath);
  return sqliteInstance;
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    return null;
  }
  if (!supabaseAdmin) {
    supabaseAdmin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabaseAdmin;
}

export function getSupabasePublicClient(): SupabaseClient | null {
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    return null;
  }
  if (!supabasePublic) {
    supabasePublic = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabasePublic;
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (env.appMode !== 'live') {
    return null;
  }
  return getSupabaseClient();
}

export interface SupabaseConnectionCheckResult {
  configured: boolean;
  url: string | null;
  connected: boolean;
  authOk: boolean;
  storageOk: boolean;
  buckets: string[];
  schemaMigrated: boolean;
  schemaError: string | null;
  checkedAt: string;
}

export async function verifySupabaseConnection(): Promise<SupabaseConnectionCheckResult> {
  const checkedAt = new Date().toISOString();
  const client = getSupabaseClient();
  if (!client) {
    return {
      configured: false,
      url: env.supabaseUrl || null,
      connected: false,
      authOk: false,
      storageOk: false,
      buckets: [],
      schemaMigrated: false,
      schemaError: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured',
      checkedAt,
    };
  }

  let authOk = false;
  let storageOk = false;
  let buckets: string[] = [];
  let schemaMigrated = false;
  let schemaError: string | null = null;

  try {
    const authRes = await client.auth.admin.listUsers({ page: 1, perPage: 1 });
    authOk = !authRes.error;
    if (authRes.error && !schemaError) {
      schemaError = authRes.error.message;
    }
  } catch (err) {
    schemaError = err instanceof Error ? err.message : 'Auth check failed';
  }

  try {
    const storageRes = await client.storage.listBuckets();
    storageOk = !storageRes.error;
    buckets = (storageRes.data || []).map((b) => b.name);
  } catch {
    storageOk = false;
  }

  try {
    const tableRes = await client.from('profiles').select('id').limit(1);
    schemaMigrated = !tableRes.error;
    if (tableRes.error) {
      schemaError = tableRes.error.message;
    }
  } catch (err) {
    schemaMigrated = false;
    schemaError = err instanceof Error ? err.message : 'Schema check failed';
  }

  return {
    configured: true,
    url: env.supabaseUrl,
    connected: authOk && storageOk,
    authOk,
    storageOk,
    buckets,
    schemaMigrated,
    schemaError,
    checkedAt,
  };
}
