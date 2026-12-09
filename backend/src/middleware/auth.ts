import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../db/index.js';
import { dbClient } from '../db/client.js';
import { ProfileWithRoles, UserRole } from '../db/types.js';

export interface AuthenticatedRequest extends Request {
  user?: ProfileWithRoles;
}

export function signAuthToken(userId: string, email: string, roles: UserRole[]): string {
  return jwt.sign({ sub: userId, email, roles }, env.jwtSecret, { expiresIn: '7d' });
}

export async function loadProfileWithRoles(userId: string): Promise<ProfileWithRoles | null> {
  const row = await dbClient.queryOne<Record<string, unknown>>(
    'SELECT * FROM profiles WHERE id = ?',
    [userId]
  );
  if (!row) return null;

  const roleRows = await dbClient.queryAll<{ role: UserRole }>(
    'SELECT role FROM user_roles WHERE user_id = ?',
    [userId]
  );
  const roles: UserRole[] = roleRows.length > 0 ? roleRows.map((r) => r.role) : ['citizen'];

  return {
    id: String(row.id),
    auth_user_id: row.auth_user_id ? String(row.auth_user_id) : null,
    full_name: String(row.full_name),
    email: String(row.email),
    mobile_number: String(row.mobile_number),
    state: String(row.state),
    district: String(row.district),
    preferred_language: String(row.preferred_language),
    onboarding_completed: Boolean(row.onboarding_completed),
    notification_sms: Boolean(row.notification_sms),
    notification_email: Boolean(row.notification_email),
    notification_push: Boolean(row.notification_push),
    location_sharing_enabled: Boolean(row.location_sharing_enabled),
    is_demo: Boolean(row.is_demo),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    roles,
    primary_role: roles[0],
  };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = header.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Invalid authentication token' });
    return;
  }

  try {
    // Try Supabase Auth verification first when in LIVE mode
    const supa = getSupabaseAdmin();
    if (supa) {
      const { data, error } = await supa.auth.getUser(token);
      if (!error && data.user) {
        const prof = await dbClient.queryOne<{ id: string }>(
          'SELECT id FROM profiles WHERE auth_user_id = ? OR LOWER(email) = LOWER(?)',
          [data.user.id, data.user.email || '']
        );
        if (prof) {
          const loaded = await loadProfileWithRoles(prof.id);
          if (loaded) {
            req.user = loaded;
            next();
            return;
          }
        }
      }
    }

    const payload = jwt.verify(token, env.jwtSecret) as { sub: string };
    const profile = await loadProfileWithRoles(payload.sub);
    if (!profile) {
      res.status(401).json({ error: 'User profile not found' });
      return;
    }
    req.user = profile;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid token' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const hasAccess = req.user.roles.some((role) => allowedRoles.includes(role));
    if (!hasAccess) {
      res.status(403).json({
        error: 'Insufficient permissions for this action',
        requiredRoles: allowedRoles,
      });
      return;
    }
    next();
  };
}
