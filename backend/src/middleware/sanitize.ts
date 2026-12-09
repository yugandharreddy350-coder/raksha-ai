import { Request, Response, NextFunction } from 'express';
import { dbClient, dbSql } from '../db/client.js';

export function sanitizeText(value: unknown, maxLength = 2000): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeBodyMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    const clean = (obj: Record<string, unknown>): Record<string, unknown> => {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === 'string') {
          out[k] = k.toLowerCase().includes('password') ? v : sanitizeText(v, 4000);
        } else if (Array.isArray(v)) {
          out[k] = v.map((item) => (typeof item === 'string' ? sanitizeText(item, 500) : item));
        } else if (v && typeof v === 'object') {
          out[k] = clean(v as Record<string, unknown>);
        } else {
          out[k] = v;
        }
      }
      return out;
    };
    req.body = clean(req.body as Record<string, unknown>);
  }
  next();
}

export function writeAuditLog(params: {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}): void {
  const now = dbSql.now();
  void dbClient
    .execute(
      `INSERT INTO audit_logs (id, actor_id, actor_role, action, entity_type, entity_id, details, ip_address, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dbSql.newId(),
        params.actorId || null,
        params.actorRole || null,
        params.action,
        params.entityType,
        params.entityId || null,
        JSON.stringify(params.details || {}),
        params.ipAddress || null,
        now,
        now,
      ]
    )
    .catch(() => {
      // Audit logging must not crash request path
    });
}
