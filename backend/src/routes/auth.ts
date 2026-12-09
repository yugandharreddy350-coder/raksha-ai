import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../db/index.js';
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

const registerSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  mobileNumber: z.string().min(8).max(20),
  state: z.string().min(2).max(80),
  district: z.string().min(2).max(80),
  preferredLanguage: z.string().min(2).max(5).default('en'),
  role: z
    .enum(['citizen', 'responder', 'hospital_admin', 'supplier', 'driver', 'admin'])
    .default('citizen'),
  locationSharingEnabled: z.boolean().default(false),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/register', authLimiter, async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const existing = await dbClient.queryOne<{ id: string }>(
      'SELECT id FROM profiles WHERE LOWER(email) = LOWER(?)',
      [data.email]
    );

    if (existing) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }

    const userId = dbSql.newId();
    let authUserId = userId;
    const now = dbSql.now();
    const passwordHash = await bcrypt.hash(data.password, 10);
    const assignedRole: UserRole = data.role;

    // Sync user into Supabase Auth when configured in LIVE mode
    const supa = getSupabaseAdmin();
    if (supa) {
      const { data: supaUser, error: supaErr } = await supa.auth.admin.createUser({
        email: data.email.toLowerCase(),
        password: data.password,
        email_confirm: true,
        user_metadata: {
          full_name: data.fullName,
          role: assignedRole,
        },
      });
      if (supaErr && !supaErr.message.toLowerCase().includes('already')) {
        res.status(400).json({ error: supaErr.message });
        return;
      }
      if (supaUser?.user?.id) {
        authUserId = supaUser.user.id;
      }
    }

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
          data.email.toLowerCase(),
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

    const profile = (await loadProfileWithRoles(userId))!;
    const token = signAuthToken(userId, profile.email, profile.roles);
    writeAuditLog({
      actorId: userId,
      actorRole: assignedRole,
      action: 'USER_REGISTERED',
      entityType: 'profiles',
      entityId: userId,
      ipAddress: req.ip,
    });

    res.status(201).json({ token, user: profile });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const row = await dbClient.queryOne<{ id: string; email: string; password_hash: string | null }>(
      'SELECT id, email, password_hash FROM profiles WHERE LOWER(email) = LOWER(?)',
      [data.email]
    );

    if (!row || !row.password_hash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const valid = await bcrypt.compare(data.password, row.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const profile = (await loadProfileWithRoles(row.id))!;
    const token = signAuthToken(profile.id, profile.email, profile.roles);
    writeAuditLog({
      actorId: profile.id,
      actorRole: profile.primary_role,
      action: 'USER_LOGIN',
      entityType: 'profiles',
      entityId: profile.id,
      ipAddress: req.ip,
    });

    res.json({ token, user: profile });
  } catch (err) {
    next(err);
  }
});

router.post('/forgot-password', authLimiter, async (req, res, next) => {
  try {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const supa = getSupabaseAdmin();
    if (supa) {
      await supa.auth.resetPasswordForEmail(email).catch(() => {});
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
        'If an account exists for this email, password reset instructions have been queued (via Supabase Auth or configured SMTP).',
    });
  } catch (err) {
    next(err);
  }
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
      preferredLanguage: z.string().min(2).max(5),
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
      preferredLanguage: z.string().min(2).max(5).optional(),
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
