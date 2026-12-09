import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname =
  typeof import.meta !== 'undefined' && import.meta.url
    ? path.dirname(fileURLToPath(import.meta.url))
    : process.cwd();
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export type AppMode = 'demo' | 'live';

export interface EnvConfig {
  appMode: AppMode;
  port: number;
  nodeEnv: string;
  frontendUrl: string;
  corsOrigins: string[];
  jwtSecret: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  supabaseDbUrl: string;
  geminiApiKey: string;
  geminiModel: string;
  aiFallbackProvider: string;
  aiFallbackApiKey: string;
  aiFallbackBaseUrl: string;
  aiFallbackModel: string;
  openWeatherApiKey: string;
  osrmBaseUrl: string;
  nominatimBaseUrl: string;
  nominatimUserAgent: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioPhoneNumber: string;
  twilioWhatsappFrom: string;
  dbPath: string;
  uploadDir: string;
}

const rawMode = (process.env.APP_MODE || 'demo').toLowerCase();
const supabaseDbUrl = (process.env.SUPABASE_DB_URL || process.env.DATABASE_URL || '').trim();
const hasSupabase = Boolean(
  (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) || supabaseDbUrl
);

const vercelProdUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim().replace(/^https?:\/\//, '').replace(/\/$/, '')}`
  : '';
const vercelPreviewUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL.trim().replace(/^https?:\/\//, '').replace(/\/$/, '')}`
  : '';

const frontendUrl = (
  process.env.FRONTEND_URL ||
  vercelProdUrl ||
  vercelPreviewUrl ||
  (process.env.NODE_ENV === 'production'
    ? 'https://raksha-ai-6c6w.vercel.app'
    : 'http://localhost:5173')
)
  .trim()
  .replace(/\/$/, '');
const extraCors = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);

const corsOrigins = Array.from(
  new Set([
    frontendUrl,
    'https://raksha-ai-6c6w.vercel.app',
    ...(vercelProdUrl ? [vercelProdUrl] : []),
    ...(vercelPreviewUrl ? [vercelPreviewUrl] : []),
    ...extraCors,
    ...(process.env.NODE_ENV !== 'production'
      ? ['http://localhost:5173', 'http://127.0.0.1:5173']
      : []),
  ])
);

export const env: EnvConfig = {
  appMode: rawMode === 'live' && hasSupabase ? 'live' : 'demo',
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl,
  corsOrigins,
  jwtSecret: process.env.JWT_SECRET || 'raksha-ai-dev-secret-change-in-production-2026',
  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  supabaseDbUrl,
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
  aiFallbackProvider: process.env.AI_FALLBACK_PROVIDER || '',
  aiFallbackApiKey: process.env.AI_FALLBACK_API_KEY || '',
  aiFallbackBaseUrl: process.env.AI_FALLBACK_BASE_URL || '',
  aiFallbackModel: process.env.AI_FALLBACK_MODEL || 'gpt-4o-mini',
  openWeatherApiKey: process.env.OPENWEATHER_API_KEY || '',
  osrmBaseUrl: process.env.OSRM_BASE_URL || 'https://router.project-osrm.org',
  nominatimBaseUrl: process.env.NOMINATIM_BASE_URL || 'https://nominatim.openstreetmap.org',
  nominatimUserAgent: process.env.NOMINATIM_USER_AGENT || 'RakshaAI-EmergencyPlatform/1.0',
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom: process.env.SMTP_FROM || '',
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
  twilioPhoneNumber: process.env.TWILIO_PHONE_NUMBER || '',
  twilioWhatsappFrom: process.env.TWILIO_WHATSAPP_FROM || '',
  dbPath:
    process.env.RAKSHA_DB_PATH ||
    (process.env.VERCEL
      ? '/tmp/raksha_ai.db'
      : path.resolve(__dirname, '../../data/raksha_ai.db')),
  uploadDir:
    process.env.RAKSHA_UPLOAD_DIR ||
    (process.env.VERCEL
      ? '/tmp/raksha_uploads'
      : path.resolve(__dirname, '../../uploads')),
};

export function getIntegrationsStatus() {
  return {
    mode: env.appMode,
    requestedMode: rawMode,
    nodeEnv: env.nodeEnv,
    supabaseConfigured: Boolean(env.supabaseUrl && env.supabaseServiceRoleKey),
    supabaseDbConfigured: Boolean(env.supabaseDbUrl),
    geminiConfigured: Boolean((process.env.GEMINI_API_KEY || env.geminiApiKey || '').trim()),
    geminiModel: env.geminiModel,
    aiFallbackConfigured: Boolean(env.aiFallbackApiKey && env.aiFallbackBaseUrl),
    openWeatherConfigured: Boolean(env.openWeatherApiKey),
    osrmBaseUrl: env.osrmBaseUrl,
    nominatimBaseUrl: env.nominatimBaseUrl,
    smsConfigured: Boolean(env.twilioAccountSid && env.twilioAuthToken && env.twilioPhoneNumber),
    whatsappConfigured: Boolean(env.twilioAccountSid && env.twilioAuthToken && env.twilioWhatsappFrom),
    emailConfigured: Boolean(env.smtpHost && env.smtpUser),
  };
}
