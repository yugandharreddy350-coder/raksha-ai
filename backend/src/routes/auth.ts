import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getSupabaseAdmin, getSupabasePublicClient } from '../db/index.js';
import { dbClient, dbSql } from '../db/client.js';
import { UserRole } from '../db/types.js';
import {
  AuthenticatedRequest,
  loadProfileWithRoles,
  requireAuth,
  signAuthToken,
} from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { writeAuditLog } from '../middleware/sanitize.js';

const router = Router();

function logAuthDebug(stage: string, details: Record<string, unknown>): void {
  if (env.nodeEnv !== 'production' && env.nodeEnv !== 'test') {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        scope: 'AUTH_DEBUG',
        stage,
        ...details,
      })
    );
  }
}

export function getRedirectPathForRole(role: UserRole): string {
  switch (role) {
    case 'admin':
      return '/admin/command-center';
    case 'hospital_admin':
      return '/hospital';
    case 'supplier':
      return '/supplier';
    case 'driver':
      return '/driver';
    case 'responder':
      return '/responder';
    default:
      return '/dashboard';
  }
}

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address').max(180),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  mobileNumber: z
    .string()
    .trim()
    .min(8, 'Enter a valid mobile number (at least 8 digits)')
    .max(20, 'Mobile number cannot exceed 20 characters')
    .refine((v) => (v.match(/\d/g) || []).length >= 8, 'Mobile number must contain at least 8 digits'),
  state: z.string().trim().min(2, 'Please select a valid state').max(80),
  district: z.string().trim().min(2, 'Please select a valid district').max(80),
  preferredLanguage: z
    .string()
    .trim()
    .min(2)
    .max(16)
    .transform((s) => s.split('-')[0].toLowerCase())
    .default('en'),
  role: z
    .enum(['citizen', 'responder', 'hospital_admin', 'supplier', 'driver', 'admin'])
    .default('citizen'),
  locationSharingEnabled: z.boolean().default(false),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address').max(180),
  password: z.string().min(1, 'Password is required').max(256),
});

async function ensureProfileForSupabaseUser(supaUser: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}) {
  const email = (supaUser.email || '').toLowerCase();
  const existing = await dbClient.queryOne<{ id: string; auth_user_id: string | null }>(
    'SELECT id, auth_user_id FROM profiles WHERE auth_user_id = ? OR LOWER(email) = LOWER(?)',
    [supaUser.id, email]
  );

  if (existing) {
    if (!existing.auth_user_id) {
      await dbClient.execute('UPDATE profiles SET auth_user_id = ?, updated_at = ? WHERE id = ?', [
        supaUser.id,
        dbSql.now(),
        existing.id,
      ]);
    }
    return loadProfileWithRoles(existing.id);
  }

  // Bootstrap safe default citizen profile for users created directly in Supabase Auth
  const meta = supaUser.user_metadata || {};
  const userId = dbSql.newId();
  const now = dbSql.now();
  const fullName =
    typeof meta.full_name === 'string' && meta.full_name.trim().length >= 2
      ? meta.full_name.trim()
      : email.split('@')[0] || 'RAKSHA Citizen';
  const mobile =
    typeof meta.mobile_number === 'string' && meta.mobile_number.trim().length >= 8
      ? meta.mobile_number.trim()
      : '0000000000';
  const state = typeof meta.state === 'string' && meta.state.trim() ? meta.state.trim() : 'Telangana';
  const district =
    typeof meta.district === 'string' && meta.district.trim() ? meta.district.trim() : 'Hyderabad';
  const lang =
    typeof meta.preferred_language === 'string' && meta.preferred_language.trim()
      ? meta.preferred_language.trim().split('-')[0].toLowerCase()
      : 'en';

  await dbClient.transaction(async (tx) => {
    await tx.execute(
      `INSERT INTO profiles (
        id, auth_user_id, full_name, email, password_hash, mobile_number,
        state, district, preferred_language, onboarding_completed,
        notification_sms, notification_email, notification_push,
        location_sharing_enabled, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        supaUser.id,
        fullName,
        email,
        mobile,
        state,
        district,
        lang,
        dbSql.boolParam(false),
        dbSql.boolParam(false),
        dbSql.boolParam(true),
        dbSql.boolParam(true),
        dbSql.boolParam(false),
        dbSql.boolParam(false),
        now,
        now,
      ]
    );
    await tx.execute(
      'INSERT INTO user_roles (id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [dbSql.newId(), userId, 'citizen', now, now]
    );
    await tx.execute(
      'INSERT INTO language_preferences (id, user_id, language_code, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [dbSql.newId(), userId, lang, now, now]
    );
  });

  return loadProfileWithRoles(userId);
}

router.post('/register', authLimiter, async (req, res, next) => {
  try {
    logAuthDebug('REGISTER_REQUEST_RECEIVED', {
      hasEmail: Boolean(req.body?.email),
      role: req.body?.role,
      mode: env.appMode,
    });

    const data = registerSchema.parse(req.body);
    logAuthDebug('REGISTER_VALIDATION_RESULT', { valid: true, email: data.email });

    if (data.role === 'admin') {
      res.status(403).json({
        error:
          'Administrator accounts cannot be self-created via public registration. Register with an operational role and request elevation from a Command Center administrator.',
        code: 'ADMIN_ROLE_RESTRICTED',
      });
      return;
    }

    const normalizedEmail = data.email.toLowerCase();
    const existing = await dbClient.queryOne<{ id: string }>(
      'SELECT id FROM profiles WHERE LOWER(email) = LOWER(?)',
      [normalizedEmail]
    );

    if (existing) {
      res.status(409).json({
        error: 'An account with this email address already exists.',
        code: 'EMAIL_EXISTS',
      });
      return;
    }

    const userId = dbSql.newId();
    let authUserId: string | null = userId;
    const now = dbSql.now();
    const assignedRole: UserRole = data.role;
    const isLiveSupabase = env.appMode === 'live' && Boolean(getSupabasePublicClient());
    let passwordHash: string | null = null;
    let supabaseAccessToken: string | null = null;
    let supabaseRefreshToken: string | null = null;
    let requiresEmailConfirmation = false;

    if (isLiveSupabase) {
      const supaPublic = getSupabasePublicClient()!;
      const { data: supaData, error: supaErr } = await supaPublic.auth.signUp({
        email: normalizedEmail,
        password: data.password,
        options: {
          emailRedirectTo: `${env.frontendUrl}/auth`,
          data: {
            full_name: data.fullName,
            mobile_number: data.mobileNumber,
            state: data.state,
            district: data.district,
            preferred_language: data.preferredLanguage,
            requested_role: assignedRole,
          },
        },
      });

      logAuthDebug('SUPABASE_SIGNUP_RESULT', {
        email: normalizedEmail,
        success: !supaErr,
        hasSession: Boolean(supaData?.session),
        identitiesCount: supaData?.user?.identities?.length ?? null,
        error: supaErr?.message || null,
      });

      if (supaErr) {
        const msg = supaErr.message.toLowerCase();
        if (msg.includes('already registered') || msg.includes('already exists')) {
          res.status(409).json({ error: 'An account with this email address already exists.', code: 'EMAIL_EXISTS' });
          return;
        }
        if (supaErr.status === 429 || msg.includes('rate limit')) {
          res.status(429).json({ error: 'Too many signup requests. Please try again shortly.' });
          return;
        }
        res.status(400).json({ error: supaErr.message });
        return;
      }

      if (supaData.user && Array.isArray(supaData.user.identities) && supaData.user.identities.length === 0) {
        res.status(409).json({ error: 'An account with this email address already exists.', code: 'EMAIL_EXISTS' });
        return;
      }

      authUserId = supaData.user?.id || userId;
      supabaseAccessToken = supaData.session?.access_token || null;
      supabaseRefreshToken = supaData.session?.refresh_token || null;
      requiresEmailConfirmation = !supaData.session;
    } else {
      passwordHash = await bcrypt.hash(data.password, 10);
    }

    try {
      await dbClient.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO profiles (
            id, auth_user_id, full_name, email, password_hash, mobile_number,
            state, district, preferred_language, onboarding_completed,
            notification_sms, notification_email, notification_push,
            location_sharing_enabled, is_demo, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            userId,
            authUserId,
            data.fullName,
            normalizedEmail,
            passwordHash,
            data.mobileNumber,
            data.state,
            data.district,
            data.preferredLanguage,
            dbSql.boolParam(false),
            dbSql.boolParam(false),
            dbSql.boolParam(true),
            dbSql.boolParam(true),
            dbSql.boolParam(data.locationSharingEnabled),
            dbSql.boolParam(env.appMode === 'demo'),
            now,
            now,
          ]
        );

        await tx.execute(
          'INSERT INTO user_roles (id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          [dbSql.newId(), userId, assignedRole, now, now]
        );

        await tx.execute(
          'INSERT INTO language_preferences (id, user_id, language_code, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          [dbSql.newId(), userId, data.preferredLanguage, now, now]
        );

        if (assignedRole === 'supplier') {
          await tx.execute(
            `INSERT INTO suppliers (id, user_id, organization_name, contact_phone, state, district, is_verified, is_demo, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              dbSql.newId(),
              userId,
              `${data.fullName} Relief Supplies`,
              data.mobileNumber,
              data.state,
              data.district,
              dbSql.boolParam(false),
              dbSql.boolParam(env.appMode === 'demo'),
              now,
              now,
            ]
          );
        } else if (assignedRole === 'driver') {
          await tx.execute(
            `INSERT INTO drivers (id, user_id, license_number, phone_number, is_available, is_demo, created_at, updated_at)
             VALUES (?, ?, 'PENDING-VERIFICATION', ?, ?, ?, ?, ?)`,
            [
              dbSql.newId(),
              userId,
              data.mobileNumber,
              dbSql.boolParam(true),
              dbSql.boolParam(env.appMode === 'demo'),
              now,
              now,
            ]
          );
        } else if (assignedRole === 'responder') {
          await tx.execute(
            `INSERT INTO responders (id, user_id, unit_name, specialization, state, district, availability_status, is_demo, created_at, updated_at)
             VALUES (?, ?, ?, 'Emergency Response', ?, ?, 'available', ?, ?, ?)`,
            [
              dbSql.newId(),
              userId,
              `${data.fullName} Unit`,
              data.state,
              data.district,
              dbSql.boolParam(env.appMode === 'demo'),
              now,
              now,
            ]
          );
        }

        if (
          data.locationSharingEnabled &&
          typeof data.latitude === 'number' &&
          typeof data.longitude === 'number'
        ) {
          await tx.execute(
            `INSERT INTO user_locations (id, user_id, latitude, longitude, source, state, district, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'gps', ?, ?, ?, ?, ?)`,
            [
              dbSql.newId(),
              userId,
              data.latitude,
              data.longitude,
              data.state,
              data.district,
              dbSql.boolParam(true),
              now,
              now,
            ]
          );
        }
      });
    } catch (dbErr) {
      // Roll back Supabase Auth user if profile transaction failed
      const supaAdmin = getSupabaseAdmin();
      if (isLiveSupabase && supaAdmin && authUserId) {
        await supaAdmin.auth.admin.deleteUser(authUserId).catch(() => {});
      }
      throw dbErr;
    }

    const profile = (await loadProfileWithRoles(userId))!;
    const token = isLiveSupabase
      ? supabaseAccessToken
      : signAuthToken(userId, profile.email, profile.roles);
    const redirectTo = getRedirectPathForRole(profile.primary_role);

    logAuthDebug('REGISTER_COMPLETE', {
      userId,
      role: profile.primary_role,
      requiresEmailConfirmation,
      redirectTo,
    });

    writeAuditLog({
      actorId: userId,
      actorRole: assignedRole,
      action: 'USER_REGISTERED',
      entityType: 'profiles',
      entityId: userId,
      ipAddress: req.ip,
    });

    res.status(201).json({
      requiresEmailConfirmation,
      message: requiresEmailConfirmation
        ? 'Account created! Please check your email and confirm your address before signing in.'
        : 'Account created successfully.',
      token,
      refreshToken: supabaseRefreshToken,
      user: profile,
      redirectTo,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    logAuthDebug('LOGIN_REQUEST_RECEIVED', {
      hasEmail: Boolean(req.body?.email),
      mode: env.appMode,
    });

    const data = loginSchema.parse(req.body);
    const normalizedEmail = data.email.toLowerCase();
    logAuthDebug('LOGIN_VALIDATION_RESULT', { valid: true, email: normalizedEmail });

    const supaPublic = env.appMode === 'live' ? getSupabasePublicClient() : null;

    if (supaPublic) {
      const { data: supaData, error: supaErr } = await supaPublic.auth.signInWithPassword({
        email: normalizedEmail,
        password: data.password,
      });

      logAuthDebug('SUPABASE_AUTH_RESULT', {
        email: normalizedEmail,
        success: !supaErr && Boolean(supaData?.session),
        error: supaErr?.message || null,
      });

      if (supaErr || !supaData.user || !supaData.session) {
        const msg = (supaErr?.message || '').toLowerCase();
        if (msg.includes('email not confirmed') || msg.includes('not confirmed')) {
          res.status(403).json({
            error:
              'Please confirm your email address before signing in. Check your inbox or request a new confirmation email.',
            code: 'EMAIL_NOT_CONFIRMED',
          });
          return;
        }
        if (supaErr?.status === 429 || msg.includes('too many requests')) {
          res.status(429).json({
            error: 'Too many login attempts. Please wait a moment and try again.',
            code: 'RATE_LIMITED',
          });
          return;
        }
        res.status(401).json({
          error: 'Incorrect email or password.',
          code: 'INVALID_CREDENTIALS',
        });
        return;
      }

      const profile = await ensureProfileForSupabaseUser(supaData.user);
      logAuthDebug('PROFILE_AND_ROLE_RESULT', {
        found: Boolean(profile),
        roles: profile?.roles || [],
      });

      if (!profile) {
        res.status(500).json({ error: 'Unable to load user profile after authentication.' });
        return;
      }

      const redirectTo = profile.onboarding_completed
        ? getRedirectPathForRole(profile.primary_role)
        : '/onboarding';
      logAuthDebug('LOGIN_REDIRECT_RESULT', { redirectTo, role: profile.primary_role });

      writeAuditLog({
        actorId: profile.id,
        actorRole: profile.primary_role,
        action: 'USER_LOGIN',
        entityType: 'profiles',
        entityId: profile.id,
        ipAddress: req.ip,
      });

      res.json({
        token: supaData.session.access_token,
        refreshToken: supaData.session.refresh_token,
        user: profile,
        redirectTo,
      });
      return;
    }

    // Demo / local offline SQLite mode
    const row = await dbClient.queryOne<{ id: string; email: string; password_hash: string | null }>(
      'SELECT id, email, password_hash FROM profiles WHERE LOWER(email) = LOWER(?)',
      [normalizedEmail]
    );

    if (!row || !row.password_hash) {
      res.status(401).json({ error: 'Incorrect email or password.', code: 'INVALID_CREDENTIALS' });
      return;
    }

    const valid = await bcrypt.compare(data.password, row.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Incorrect email or password.', code: 'INVALID_CREDENTIALS' });
      return;
    }

    const profile = (await loadProfileWithRoles(row.id))!;
    const token = signAuthToken(profile.id, profile.email, profile.roles);
    const redirectTo = profile.onboarding_completed
      ? getRedirectPathForRole(profile.primary_role)
      : '/onboarding';

    logAuthDebug('LOGIN_DEMO_SUCCESS', { role: profile.primary_role, redirectTo });

    writeAuditLog({
      actorId: profile.id,
      actorRole: profile.primary_role,
      action: 'USER_LOGIN',
      entityType: 'profiles',
      entityId: profile.id,
      ipAddress: req.ip,
    });

    res.json({ token, user: profile, redirectTo });
  } catch (err) {
    next(err);
  }
});

router.post('/supabase-session', authLimiter, async (req, res, next) => {
  try {
    const header = req.headers.authorization;
    const token =
      (header && header.startsWith('Bearer ') ? header.slice(7).trim() : '') ||
      (typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '');

    if (!token) {
      res.status(401).json({ error: 'Supabase access token required' });
      return;
    }

    const supaAdmin = getSupabaseAdmin();
    if (!supaAdmin) {
      res.status(400).json({ error: 'Supabase Auth is only active in live mode' });
      return;
    }

    const { data, error } = await supaAdmin.auth.getUser(token);
    if (error || !data.user) {
      logAuthDebug('SUPABASE_SESSION_VERIFY_FAILED', { error: error?.message || 'no user' });
      res.status(401).json({ error: 'Session expired or invalid Supabase token' });
      return;
    }

    const profile = await ensureProfileForSupabaseUser(data.user);
    if (!profile) {
      res.status(500).json({ error: 'Failed to load profile for authenticated Supabase user' });
      return;
    }

    const prefs = await dbClient.queryOne('SELECT * FROM language_preferences WHERE user_id = ?', [
      profile.id,
    ]);
    const redirectTo = profile.onboarding_completed
      ? getRedirectPathForRole(profile.primary_role)
      : '/onboarding';

    logAuthDebug('SUPABASE_SESSION_SYNCED', {
      userId: profile.id,
      roles: profile.roles,
      redirectTo,
    });

    res.json({
      user: profile,
      preferences: prefs || null,
      redirectTo,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/resend-confirmation', authLimiter, async (req, res, next) => {
  try {
    const { email } = z
      .object({
        email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
      })
      .parse(req.body);

    const supaPublic = getSupabasePublicClient();
    if (supaPublic) {
      const { error } = await supaPublic.auth.resend({
        type: 'signup',
        email: email.toLowerCase(),
        options: { emailRedirectTo: `${env.frontendUrl}/auth` },
      });
      if (error) {
        res.status(error.status === 429 ? 429 : 400).json({ error: error.message });
        return;
      }
    }

    res.json({
      sent: true,
      message: 'If this account is pending verification, a confirmation email has been sent.',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/forgot-password', authLimiter, async (req, res, next) => {
  try {
    const { email } = z
      .object({
        email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
      })
      .parse(req.body);

    const supaPublic = getSupabasePublicClient();
    if (supaPublic) {
      await supaPublic.auth
        .resetPasswordForEmail(email.toLowerCase(), {
          redirectTo: `${env.frontendUrl}/auth?mode=reset`,
        })
        .catch(() => {});
    }
    writeAuditLog({
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'profiles',
      details: { email },
      ipAddress: req.ip,
    });
    res.json({
      accepted: true,
      message:
        'If an account exists for this email, password reset instructions have been sent.',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', async (req: AuthenticatedRequest, res) => {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    writeAuditLog({
      action: 'USER_LOGOUT',
      entityType: 'profiles',
      ipAddress: req.ip,
    });
  }
  res.json({ loggedOut: true });
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const prefs = await dbClient.queryOne('SELECT * FROM language_preferences WHERE user_id = ?', [
      req.user!.id,
    ]);
    const contacts = await dbClient.queryAll(
      'SELECT * FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC',
      [req.user!.id]
    );

    res.json({
      user: req.user,
      preferences: prefs || null,
      emergencyContacts: contacts,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/onboarding', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      preferredLanguage: z
        .string()
        .trim()
        .min(2)
        .max(16)
        .transform((s) => s.split('-')[0].toLowerCase()),
      state: z.string().min(2).max(80),
      district: z.string().min(2).max(80),
      locationSharingEnabled: z.boolean(),
      notificationSms: z.boolean().default(false),
      notificationEmail: z.boolean().default(true),
      notificationPush: z.boolean().default(true),
      emergencyContact: z
        .object({
          contactName: z.string().min(2).max(100),
          relationship: z.string().min(2).max(60),
          phoneNumber: z.string().min(8).max(20),
          shareLiveLocation: z.boolean().default(false),
        })
        .optional(),
    });
    const data = schema.parse(req.body);
    const now = dbSql.now();
    const userId = req.user!.id;

    await dbClient.transaction(async (tx) => {
      await tx.execute(
        `UPDATE profiles
         SET preferred_language = ?, state = ?, district = ?,
             location_sharing_enabled = ?, notification_sms = ?,
             notification_email = ?, notification_push = ?,
             onboarding_completed = ${dbSql.boolLit(true)}, updated_at = ?
         WHERE id = ?`,
        [
          data.preferredLanguage,
          data.state,
          data.district,
          dbSql.boolParam(data.locationSharingEnabled),
          dbSql.boolParam(data.notificationSms),
          dbSql.boolParam(data.notificationEmail),
          dbSql.boolParam(data.notificationPush),
          now,
          userId,
        ]
      );

      await tx.execute(
        'UPDATE language_preferences SET language_code = ?, updated_at = ? WHERE user_id = ?',
        [data.preferredLanguage, now, userId]
      );

      if (data.emergencyContact) {
        await tx.execute(
          `INSERT INTO emergency_contacts (id, user_id, contact_name, relationship, phone_number, share_live_location, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            dbSql.newId(),
            userId,
            data.emergencyContact.contactName,
            data.emergencyContact.relationship,
            data.emergencyContact.phoneNumber,
            dbSql.boolParam(data.emergencyContact.shareLiveLocation),
            now,
            now,
          ]
        );
      }
    });

    res.json({ user: await loadProfileWithRoles(userId) });
  } catch (err) {
    next(err);
  }
});

router.patch('/profile', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      fullName: z.string().min(2).max(120).optional(),
      mobileNumber: z.string().min(8).max(20).optional(),
      state: z.string().min(2).max(80).optional(),
      district: z.string().min(2).max(80).optional(),
      preferredLanguage: z
        .string()
        .trim()
        .min(2)
        .max(16)
        .transform((s) => s.split('-')[0].toLowerCase())
        .optional(),
      notificationSms: z.boolean().optional(),
      notificationEmail: z.boolean().optional(),
      notificationPush: z.boolean().optional(),
      locationSharingEnabled: z.boolean().optional(),
    });
    const data = schema.parse(req.body);
    const cur = req.user!;
    const now = dbSql.now();

    await dbClient.execute(
      `UPDATE profiles
       SET full_name = ?, mobile_number = ?, state = ?, district = ?,
           preferred_language = ?, notification_sms = ?, notification_email = ?,
           notification_push = ?, location_sharing_enabled = ?, updated_at = ?
       WHERE id = ?`,
      [
        data.fullName ?? cur.full_name,
        data.mobileNumber ?? cur.mobile_number,
        data.state ?? cur.state,
        data.district ?? cur.district,
        data.preferredLanguage ?? cur.preferred_language,
        dbSql.boolParam(data.notificationSms ?? cur.notification_sms),
        dbSql.boolParam(data.notificationEmail ?? cur.notification_email),
        dbSql.boolParam(data.notificationPush ?? cur.notification_push),
        dbSql.boolParam(data.locationSharingEnabled ?? cur.location_sharing_enabled),
        now,
        cur.id,
      ]
    );

    if (data.preferredLanguage) {
      await dbClient.execute(
        'UPDATE language_preferences SET language_code = ?, updated_at = ? WHERE user_id = ?',
        [data.preferredLanguage, now, cur.id]
      );
    }

    res.json({ user: await loadProfileWithRoles(cur.id) });
  } catch (err) {
    next(err);
  }
});

router.patch('/preferences', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      language_code: z.string().min(2).max(5).optional(),
      voice_input_enabled: z.boolean().optional(),
      tts_enabled: z.boolean().optional(),
      simple_language_mode: z.boolean().optional(),
      large_text_mode: z.boolean().optional(),
      high_contrast_mode: z.boolean().optional(),
    });
    const data = schema.parse(req.body);
    const now = dbSql.now();
    const existing = await dbClient.queryOne<Record<string, unknown>>(
      'SELECT * FROM language_preferences WHERE user_id = ?',
      [req.user!.id]
    );

    if (!existing) {
      await dbClient.execute(
        `INSERT INTO language_preferences (id, user_id, language_code, voice_input_enabled, tts_enabled, simple_language_mode, large_text_mode, high_contrast_mode, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          dbSql.newId(),
          req.user!.id,
          data.language_code ?? req.user!.preferred_language,
          dbSql.boolParam(data.voice_input_enabled ?? true),
          dbSql.boolParam(data.tts_enabled ?? false),
          dbSql.boolParam(data.simple_language_mode ?? false),
          dbSql.boolParam(data.large_text_mode ?? false),
          dbSql.boolParam(data.high_contrast_mode ?? false),
          now,
          now,
        ]
      );
    } else {
      await dbClient.execute(
        `UPDATE language_preferences
         SET language_code = ?, voice_input_enabled = ?, tts_enabled = ?,
             simple_language_mode = ?, large_text_mode = ?, high_contrast_mode = ?, updated_at = ?
         WHERE user_id = ?`,
        [
          String(data.language_code ?? existing.language_code),
          dbSql.boolParam(data.voice_input_enabled ?? Boolean(existing.voice_input_enabled)),
          dbSql.boolParam(data.tts_enabled ?? Boolean(existing.tts_enabled)),
          dbSql.boolParam(data.simple_language_mode ?? Boolean(existing.simple_language_mode)),
          dbSql.boolParam(data.large_text_mode ?? Boolean(existing.large_text_mode)),
          dbSql.boolParam(data.high_contrast_mode ?? Boolean(existing.high_contrast_mode)),
          now,
          req.user!.id,
        ]
      );
    }

    if (data.language_code) {
      await dbClient.execute('UPDATE profiles SET preferred_language = ?, updated_at = ? WHERE id = ?', [
        data.language_code,
        now,
        req.user!.id,
      ]);
    }

    const updated = await dbClient.queryOne('SELECT * FROM language_preferences WHERE user_id = ?', [
      req.user!.id,
    ]);
    res.json({ preferences: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/emergency-contacts', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const contacts = await dbClient.queryAll(
      'SELECT * FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC',
      [req.user!.id]
    );
    res.json({ contacts });
  } catch (err) {
    next(err);
  }
});

router.post('/emergency-contacts', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      contactName: z.string().min(2).max(100),
      relationship: z.string().min(2).max(60),
      phoneNumber: z.string().min(8).max(20),
      shareLiveLocation: z.boolean().default(false),
    });
    const data = schema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();
    await dbClient.execute(
      `INSERT INTO emergency_contacts (id, user_id, contact_name, relationship, phone_number, share_live_location, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user!.id,
        data.contactName,
        data.relationship,
        data.phoneNumber,
        dbSql.boolParam(data.shareLiveLocation),
        now,
        now,
      ]
    );

    const created = await dbClient.queryOne('SELECT * FROM emergency_contacts WHERE id = ?', [id]);
    res.status(201).json({ contact: created });
  } catch (err) {
    next(err);
  }
});

router.delete('/emergency-contacts/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const resDel = await dbClient.execute(
      'DELETE FROM emergency_contacts WHERE id = ? AND user_id = ?',
      [String(req.params.id), req.user!.id]
    );
    if (resDel.changes === 0) {
      res.status(404).json({ error: 'Emergency contact not found' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
