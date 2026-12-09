import { Router } from 'express';
import { z } from 'zod';
import { dbClient, dbSql } from '../db/client.js';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../middleware/sanitize.js';
import { calculateSafeRoute } from '../services/external/osrm.js';

const router = Router();

router.post('/optimise', requireAuth, async (req, res, next) => {
  try {
    const schema = z.object({
      originLat: z.number().min(-90).max(90),
      originLng: z.number().min(-180).max(180),
      destLat: z.number().min(-90).max(90),
      destLng: z.number().min(-180).max(180),
      vehicleType: z.string().default('relief_truck'),
    });
    const data = schema.parse(req.body);
    const routeResult = await calculateSafeRoute(data);
    const id = dbSql.newId();
    const now = dbSql.now();

    await dbClient.execute(
      `INSERT INTO route_records (
        id, origin_lat, origin_lng, dest_lat, dest_lng, vehicle_type,
        distance_km, duration_minutes, geometry_geojson, alternative_geojson,
        known_hazards, safety_confidence, data_source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        data.originLat,
        data.originLng,
        data.destLat,
        data.destLng,
        data.vehicleType,
        routeResult.distanceKm,
        routeResult.durationMinutes,
        JSON.stringify(routeResult.geometryGeojson),
        routeResult.alternativeGeojson ? JSON.stringify(routeResult.alternativeGeojson) : null,
        JSON.stringify(routeResult.knownHazards),
        routeResult.safetyConfidence,
        routeResult.dataSource,
        now,
        now,
      ]
    );

    res.json({ routeId: id, ...routeResult });
  } catch (err) {
    next(err);
  }
});

router.get('/records', requireAuth, async (_req, res, next) => {
  try {
    const records = await dbClient.queryAll('SELECT * FROM route_records ORDER BY created_at DESC LIMIT 25');
    res.json({ records });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/approve', requireAuth, requireRole('admin', 'responder'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    const now = dbSql.now();
    const result = await dbClient.execute(
      `UPDATE route_records
       SET approved_by = ?, approved_at = ?, safety_confidence = 'verified_clear', updated_at = ?
       WHERE id = ?`,
      [req.user!.id, now, now, id]
    );

    if (result.changes === 0) {
      res.status(404).json({ error: 'Route record not found' });
      return;
    }

    writeAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.primary_role,
      action: 'ROUTE_APPROVED',
      entityType: 'route_records',
      entityId: id,
    });

    res.json({ route: await dbClient.queryOne('SELECT * FROM route_records WHERE id = ?', [id]) });
  } catch (err) {
    next(err);
  }
});

export default router;
