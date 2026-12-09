import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { dbClient, dbSql } from '../db/client.js';
import { DeliveryAssignmentRecord } from '../db/types.js';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { emitRealtimeEvent, notifyUsersByRole } from '../services/external/notifications.js';

const router = Router();

router.get('/vehicles', requireAuth, async (_req, res, next) => {
  try {
    const vehicles = await dbClient.queryAll(
      `SELECT v.*,
              vl.latitude as latest_lat,
              vl.longitude as latest_lng,
              vl.source as latest_location_source,
              vl.recorded_at as latest_recorded_at,
              p.full_name as driver_name,
              d.phone_number as driver_phone
       FROM delivery_vehicles v
       LEFT JOIN vehicle_locations vl ON vl.id = (
         SELECT id FROM vehicle_locations WHERE vehicle_id = v.id ORDER BY recorded_at DESC LIMIT 1
       )
       LEFT JOIN drivers d ON d.assigned_vehicle_id = v.id
       LEFT JOIN profiles p ON p.id = d.user_id
       ORDER BY v.created_at DESC`
    );

    res.json({ mode: env.appMode, vehicles });
  } catch (err) {
    next(err);
  }
});

router.post('/vehicles', requireAuth, requireRole('admin', 'supplier'), async (req, res, next) => {
  try {
    const schema = z.object({
      registrationNumber: z.string().min(4).max(30),
      vehicleType: z.enum([
        'ambulance',
        'relief_truck',
        'water_tanker',
        'food_delivery',
        'rescue_vehicle',
        'fire_service',
      ]),
      capacityKg: z.number().int().positive().default(2000),
      state: z.string().min(2).max(80),
      district: z.string().min(2).max(80),
    });
    const data = schema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();

    await dbClient.execute(
      `INSERT INTO delivery_vehicles (id, registration_number, vehicle_type, capacity_kg, status, state, district, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'available', ?, ?, ?, ?, ?)`,
      [
        id,
        data.registrationNumber.toUpperCase(),
        data.vehicleType,
        data.capacityKg,
        data.state,
        data.district,
        dbSql.boolParam(env.appMode === 'demo'),
        now,
        now,
      ]
    );

    res.status(201).json({ vehicle: await dbClient.queryOne('SELECT * FROM delivery_vehicles WHERE id = ?', [id]) });
  } catch (err) {
    next(err);
  }
});

router.post('/vehicles/location', requireAuth, requireRole('driver', 'admin', 'responder'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      vehicleId: z.string().min(1),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      speedKmh: z.number().nonnegative().optional(),
      source: z.enum(['gps', 'manual']).default('gps'),
    });
    const data = schema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();

    await dbClient.execute(
      `INSERT INTO vehicle_locations (id, vehicle_id, latitude, longitude, speed_kmh, source, is_demo, recorded_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        data.vehicleId,
        data.latitude,
        data.longitude,
        data.speedKmh ?? null,
        data.source,
        dbSql.boolParam(env.appMode === 'demo'),
        now,
        now,
        now,
      ]
    );

    const payload = {
      vehicleId: data.vehicleId,
      latitude: data.latitude,
      longitude: data.longitude,
      source: data.source,
      recordedAt: now,
    };
    emitRealtimeEvent('vehicle:location_updated', payload);
    res.json({ location: payload });
  } catch (err) {
    next(err);
  }
});

router.get('/drivers', requireAuth, requireRole('admin', 'supplier', 'driver'), async (_req, res, next) => {
  try {
    const drivers = await dbClient.queryAll(
      `SELECT d.*, p.full_name, p.email, v.registration_number, v.vehicle_type
       FROM drivers d
       JOIN profiles p ON p.id = d.user_id
       LEFT JOIN delivery_vehicles v ON v.id = d.assigned_vehicle_id`
    );
    res.json({ drivers });
  } catch (err) {
    next(err);
  }
});

router.get('/deliveries', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const isDriverOnly = req.user!.roles.includes('driver') && !req.user!.roles.includes('admin');
    const query = `
      SELECT da.*, so.order_code, so.quantity_allocated,
             i.item_name, i.unit, sr.delivery_address,
             v.registration_number, v.vehicle_type,
             p.full_name as driver_name, d.user_id as driver_user_id
      FROM delivery_assignments da
      JOIN supply_orders so ON so.id = da.supply_order_id
      JOIN inventory i ON i.id = so.inventory_id
      JOIN supply_requests sr ON sr.id = so.supply_request_id
      JOIN delivery_vehicles v ON v.id = da.vehicle_id
      JOIN drivers d ON d.id = da.driver_id
      JOIN profiles p ON p.id = d.user_id
      ${isDriverOnly ? 'WHERE d.user_id = ?' : ''}
      ORDER BY da.created_at DESC
    `;
    const deliveries = isDriverOnly
      ? await dbClient.queryAll(query, [req.user!.id])
      : await dbClient.queryAll(query);
    res.json({ deliveries });
  } catch (err) {
    next(err);
  }
});

router.post('/deliveries', requireAuth, requireRole('admin', 'supplier'), async (req, res, next) => {
  try {
    const schema = z.object({
      supplyOrderId: z.string().min(1),
      vehicleId: z.string().min(1),
      driverId: z.string().min(1),
      etaMinutes: z.number().int().positive().default(45),
    });
    const data = schema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();

    await dbClient.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO delivery_assignments (id, supply_order_id, vehicle_id, driver_id, status, eta_minutes, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'assigned', ?, ?, ?, ?)`,
        [
          id,
          data.supplyOrderId,
          data.vehicleId,
          data.driverId,
          data.etaMinutes,
          dbSql.boolParam(env.appMode === 'demo'),
          now,
          now,
        ]
      );

      await tx.execute(`UPDATE delivery_vehicles SET status = 'assigned', updated_at = ? WHERE id = ?`, [
        now,
        data.vehicleId,
      ]);
      await tx.execute(`UPDATE supply_orders SET status = 'dispatched', updated_at = ? WHERE id = ?`, [
        now,
        data.supplyOrderId,
      ]);
    });

    await notifyUsersByRole(['driver'], {
      title: 'New Delivery Assignment',
      message: 'You have been assigned a relief supply delivery. Please review route and update status.',
      category: 'delivery',
      relatedEntityType: 'delivery_assignments',
      relatedEntityId: id,
    });

    const created = await dbClient.queryOne('SELECT * FROM delivery_assignments WHERE id = ?', [id]);
    emitRealtimeEvent('delivery:assigned', created);
    res.status(201).json({ delivery: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/deliveries/:id/status', requireAuth, requireRole('driver', 'admin', 'supplier'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum(['assigned', 'on_the_way', 'arrived', 'completed', 'cancelled']),
    });
    const data = schema.parse(req.body);
    const id = String(req.params.id);
    const existing = await dbClient.queryOne<DeliveryAssignmentRecord>(
      'SELECT * FROM delivery_assignments WHERE id = ?',
      [id]
    );

    if (!existing) {
      res.status(404).json({ error: 'Delivery assignment not found' });
      return;
    }

    const now = dbSql.now();
    await dbClient.transaction(async (tx) => {
      await tx.execute(
        `UPDATE delivery_assignments
         SET status = ?,
             dispatched_at = CASE WHEN ? = 'on_the_way' AND dispatched_at IS NULL THEN ? ELSE dispatched_at END,
             completed_at = CASE WHEN ? = 'completed' THEN ? ELSE completed_at END,
             updated_at = ?
         WHERE id = ?`,
        [data.status, data.status, now, data.status, now, now, id]
      );

      const vehicleStatus = data.status === 'completed' || data.status === 'cancelled' ? 'available' : data.status;
      await tx.execute('UPDATE delivery_vehicles SET status = ?, updated_at = ? WHERE id = ?', [
        vehicleStatus,
        now,
        existing.vehicle_id,
      ]);

      if (data.status === 'completed') {
        await tx.execute(`UPDATE supply_orders SET status = 'delivered', updated_at = ? WHERE id = ?`, [
          now,
          existing.supply_order_id,
        ]);
      } else if (data.status === 'on_the_way') {
        await tx.execute(`UPDATE supply_orders SET status = 'in_transit', updated_at = ? WHERE id = ?`, [
          now,
          existing.supply_order_id,
        ]);
      }
    });

    const updated = await dbClient.queryOne('SELECT * FROM delivery_assignments WHERE id = ?', [id]);
    emitRealtimeEvent('delivery:updated', updated);
    res.json({ delivery: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
