import { Router } from 'express';
import { z } from 'zod';
import { dbClient, dbSql } from '../db/client.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { runLocationIntelligenceAgent } from '../services/agents/locationIntelligenceAgent.js';
import { geocodeLocation, reverseGeocode } from '../services/external/nominatim.js';

const router = Router();

router.post('/update', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      accuracyMeters: z.number().nonnegative().optional(),
      source: z.enum(['gps', 'manual']).default('gps'),
      addressLabel: z.string().max(300).optional(),
      state: z.string().max(80).optional(),
      district: z.string().max(80).optional(),
    });
    const data = schema.parse(req.body);
    const now = dbSql.now();
    const id = dbSql.newId();

    let resolvedLabel = data.addressLabel || null;
    if (!resolvedLabel) {
      const rev = await reverseGeocode(data.latitude, data.longitude);
      if (rev) resolvedLabel = rev.displayName;
    }

    await dbClient.transaction(async (tx) => {
      await tx.execute(
        `UPDATE user_locations SET is_active = ${dbSql.boolLit(false)}, updated_at = ? WHERE user_id = ?`,
        [now, req.user!.id]
      );

      await tx.execute(
        `INSERT INTO user_locations (id, user_id, latitude, longitude, accuracy_meters, source, address_label, state, district, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.user!.id,
          data.latitude,
          data.longitude,
          data.accuracyMeters ?? null,
          data.source,
          resolvedLabel,
          data.state || req.user!.state,
          data.district || req.user!.district,
          dbSql.boolParam(true),
          now,
          now,
        ]
      );

      await tx.execute(
        `UPDATE profiles SET location_sharing_enabled = ${dbSql.boolLit(true)}, updated_at = ? WHERE id = ?`,
        [now, req.user!.id]
      );
    });

    const location = await dbClient.queryOne('SELECT * FROM user_locations WHERE id = ?', [id]);
    res.json({ location });
  } catch (err) {
    next(err);
  }
});

router.get('/current', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const location = await dbClient.queryOne(
      `SELECT * FROM user_locations WHERE user_id = ? AND is_active = ${dbSql.boolLit(true)} ORDER BY updated_at DESC LIMIT 1`,
      [req.user!.id]
    );
    res.json({
      locationSharingEnabled: req.user!.location_sharing_enabled,
      location: location || null,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/privacy', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { locationSharingEnabled } = z.object({ locationSharingEnabled: z.boolean() }).parse(req.body);
    const now = dbSql.now();
    await dbClient.transaction(async (tx) => {
      await tx.execute(
        'UPDATE profiles SET location_sharing_enabled = ?, updated_at = ? WHERE id = ?',
        [dbSql.boolParam(locationSharingEnabled), now, req.user!.id]
      );
      if (!locationSharingEnabled) {
        await tx.execute(
          `UPDATE user_locations SET is_active = ${dbSql.boolLit(false)}, updated_at = ? WHERE user_id = ?`,
          [now, req.user!.id]
        );
      }
    });
    res.json({ locationSharingEnabled });
  } catch (err) {
    next(err);
  }
});

router.get('/nearby', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const lat = req.query.lat ? Number(req.query.lat) : undefined;
    const lng = req.query.lng ? Number(req.query.lng) : undefined;
    const radiusKm = req.query.radiusKm ? Number(req.query.radiusKm) : 50;

    const intel = await runLocationIntelligenceAgent({
      latitude: Number.isFinite(lat) ? lat : undefined,
      longitude: Number.isFinite(lng) ? lng : undefined,
      state: (req.query.state as string) || req.user!.state,
      district: (req.query.district as string) || req.user!.district,
      radiusKm,
    });
    res.json(intel);
  } catch (err) {
    next(err);
  }
});

router.get('/geocode', requireAuth, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.status(400).json({ error: 'Search query q is required' });
      return;
    }
    const result = await geocodeLocation(q);
    if (!result) {
      res.status(404).json({ error: 'Location could not be resolved from OpenStreetMap Nominatim.' });
      return;
    }
    res.json({ result });
  } catch (err) {
    next(err);
  }
});

export default router;
