import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';

export interface GeminiClientLike {
  models: {
    generateContent: (params: Record<string, unknown>) => Promise<{
      text?: string;
      functionCalls?: Array<{ name?: string; args?: Record<string, unknown> }>;
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
            functionCall?: { name?: string; args?: Record<string, unknown> };
          }>;
        };
      }>;
    }>;
  };
}

export interface GeminiConnectionStatus {
  configured: boolean;
  connected: boolean;
  status: 'connected' | 'not_configured' | 'quota_exceeded' | 'invalid_key' | 'error';
  model: string;
  latencyMs: number | null;
  checkedAt: string;
  message: string;
}

export function getActiveGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || env.geminiApiKey || '').trim();
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = getActiveGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

export function classifyGeminiError(err: unknown): {
  status: 'quota_exceeded' | 'invalid_key' | 'error';
  httpStatus: number;
  userMessage: string;
} {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('rate limit')) {
    return {
      status: 'quota_exceeded',
      httpStatus: 429,
      userMessage: 'Gemini API quota or rate limit reached. Please retry shortly or configure an AI fallback provider.',
    };
  }
  if (lower.includes('401') || lower.includes('403') || lower.includes('api_key_invalid') || lower.includes('invalid api key') || lower.includes('permission denied')) {
    return {
      status: 'invalid_key',
      httpStatus: 401,
      userMessage: 'Gemini API authentication failed. Please verify the GEMINI_API_KEY environment variable on the backend.',
    };
  }
  return {
    status: 'error',
    httpStatus: 502,
    userMessage: 'Gemini API request could not be completed at this moment.',
  };
}

let lastVerificationCache: GeminiConnectionStatus | null = null;

export function getCachedGeminiStatus(): GeminiConnectionStatus {
  const configured = Boolean(getActiveGeminiApiKey());
  if (!configured) {
    return {
      configured: false,
      connected: false,
      status: 'not_configured',
      model: env.geminiModel,
      latencyMs: null,
      checkedAt: new Date().toISOString(),
      message: 'GEMINI_API_KEY environment variable is not set on the backend server.',
    };
  }
  if (lastVerificationCache) {
    return lastVerificationCache;
  }
  return {
    configured: true,
    connected: false,
    status: 'error',
    model: env.geminiModel,
    latencyMs: null,
    checkedAt: new Date().toISOString(),
    message: 'GEMINI_API_KEY is configured. Click "Verify Connection" to run a live SDK test request.',
  };
}

export async function verifyGeminiConnection(
  overrideClient?: GeminiClientLike
): Promise<GeminiConnectionStatus> {
  const client = overrideClient || getGeminiClient();
  if (!client) {
    lastVerificationCache = getCachedGeminiStatus();
    return lastVerificationCache;
  }

  const t0 = Date.now();
  try {
    const resp = await Promise.race([
      client.models.generateContent({
        model: env.geminiModel,
        contents: 'Reply with the single word OK.',
        config: { temperature: 0 },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini verification timed out after 8s')), 8000)
      ),
    ]);

    const replyText =
      resp.text ||
      resp.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ||
      '';

    const hasCandidates = Boolean(resp.candidates && resp.candidates.length > 0);
    lastVerificationCache = {
      configured: true,
      connected: Boolean(replyText.trim()) || hasCandidates,
      status: 'connected',
      model: env.geminiModel,
      latencyMs: Date.now() - t0,
      checkedAt: new Date().toISOString(),
      message: `Connected via @google/genai SDK (${env.geminiModel}).`,
    };
    return lastVerificationCache;
  } catch (err) {
    const classified = classifyGeminiError(err);
    lastVerificationCache = {
      configured: true,
      connected: false,
      status: classified.status,
      model: env.geminiModel,
      latencyMs: Date.now() - t0,
      checkedAt: new Date().toISOString(),
      message: classified.userMessage,
    };
    return lastVerificationCache;
  }
}
