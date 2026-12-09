import { getPublicSupabaseClient } from './supabase';

export function getApiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return '/api';
  return raw.endsWith('/api') ? raw : `${raw}/api`;
}

export function getBackendOrigin(): string {
  const explicitSocket = (import.meta.env.VITE_SOCKET_URL || '').trim().replace(/\/+$/, '');
  if (explicitSocket) return explicitSocket;

  const rawApi = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  if (rawApi && rawApi.startsWith('http')) {
    return rawApi.replace(/\/api$/, '');
  }

  if (import.meta.env.DEV) {
    return 'http://localhost:4000';
  }
  return typeof window !== 'undefined' ? window.location.origin : '';
}

const API_BASE = getApiBaseUrl();

export interface OfflineQueuedReport {
  id: string;
  endpoint: string;
  payload: unknown;
  createdAt: string;
}

const TOKEN_KEY = 'raksha_token';
const QUEUE_KEY = 'raksha_offline_queue';
const CACHE_KEY = 'raksha_cached_emergency_info';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string, remember = true) {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  if (remember) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    sessionStorage.setItem(TOKEN_KEY, token);
  }
}

export function clearStoredToken() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}

export function getOfflineQueue(): OfflineQueuedReport[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function addToOfflineQueue(endpoint: string, payload: unknown): OfflineQueuedReport {
  const queue = getOfflineQueue();
  const item: OfflineQueuedReport = {
    id: `offline-${Date.now()}`,
    endpoint,
    payload,
    createdAt: new Date().toISOString(),
  };
  queue.push(item);
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  window.dispatchEvent(new Event('raksha-offline-queue-changed'));
  return item;
}

export function saveEmergencyCache(data: unknown) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ savedAt: new Date().toISOString(), data })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function loadEmergencyCache(): { savedAt: string; data: Record<string, unknown> } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export interface ValidationDetail {
  field?: string;
  path?: string;
  message: string;
}

export class ApiRequestError extends Error {
  status: number;
  code?: string;
  details?: ValidationDetail[];

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: ValidationDetail[]
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function getActiveAccessToken(): Promise<string | null> {
  const sb = getPublicSupabaseClient();
  if (sb) {
    try {
      const { data } = await sb.auth.getSession();
      if (data.session?.access_token) {
        return data.session.access_token;
      }
    } catch {
      // fall through
    }
  }
  return getStoredToken();
}

export async function apiRequest<T = unknown>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getActiveAccessToken();
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const resp = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  if (!resp.ok) {
    let errMsg = `Request failed (${resp.status})`;
    let errCode: string | undefined;
    let errDetails: ValidationDetail[] | undefined;
    try {
      const errBody = (await resp.json()) as {
        error?: string;
        detail?: string;
        code?: string;
        details?: ValidationDetail[];
      };
      errCode = errBody.code;
      errDetails = Array.isArray(errBody.details) ? errBody.details : undefined;
      if (errDetails && errDetails.length > 0) {
        errMsg = errDetails
          .map((d) => `${d.field || d.path || 'input'}: ${d.message}`)
          .join('; ');
      } else {
        errMsg = errBody.error || errBody.detail || errMsg;
      }
    } catch {
      // ignore json parse failure
    }
    throw new ApiRequestError(errMsg, resp.status, errCode, errDetails);
  }

  const contentType = resp.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    return (await resp.text()) as unknown as T;
  }
  return (await resp.json()) as T;
}

export async function syncOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  const queue = getOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const remaining: OfflineQueuedReport[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      await apiRequest(item.endpoint, {
        method: 'POST',
        body: JSON.stringify(item.payload),
      });
      synced += 1;
    } catch {
      remaining.push(item);
    }
  }

  localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  window.dispatchEvent(new Event('raksha-offline-queue-changed'));
  return { synced, remaining: remaining.length };
}
