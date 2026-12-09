import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Browser client ONLY uses public URL and anon/publishable key.
// NEVER put SUPABASE_SERVICE_ROLE_KEY or GEMINI_API_KEY in VITE_ variables.
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

let client: SupabaseClient | null = null;

export function isSupabaseBrowserConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export function getPublicSupabaseClient(): SupabaseClient | null {
  if (!supabaseUrl || !supabaseAnonKey) return null;
  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey);
  }
  return client;
}

export const supabase = getPublicSupabaseClient();

export async function checkSupabaseBrowserClient(): Promise<{
  configured: boolean;
  reachable: boolean;
  error?: string;
}> {
  const sb = getPublicSupabaseClient();
  if (!sb) {
    return { configured: false, reachable: false, error: 'VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY missing' };
  }
  try {
    const { error } = await sb.auth.getSession();
    return { configured: true, reachable: !error, error: error?.message };
  } catch (err) {
    return {
      configured: true,
      reachable: false,
      error: err instanceof Error ? err.message : 'Supabase connection check failed',
    };
  }
}
