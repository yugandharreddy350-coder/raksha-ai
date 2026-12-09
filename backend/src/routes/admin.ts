import { Router } from 'express';
import { z } from 'zod';
import { env, getIntegrationsStatus } from '../config/env.js';
import { dbClient, dbSql, isPostgresActive } from '../db/client.js';
import { verifySupabaseConnection } from '../db/index.js';
import { testPostgresConnection } from '../db/pgClient.js';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../middleware/sanitize.js';
import { emitRealtimeEvent, notifyUsersByRole } from '../services/external/notifications.js';
import { getCachedGeminiStatus, verifyGeminiConnection } from '../services/geminiClient.js';

const router = Router();

router.get('/system-status', async (_req, res) => {
  const pgCheck = isPostgresActive() ? await testPostgresConnection() : null;
  res.json({
    status: 'ok',
    ...getIntegrationsStatus(),
    databaseEngine: isPostgresActive() ? 'supabase_postgresql' : 'local_sqlite_demo',
    postgresConnected: pgCheck ? pgCheck.connected : null,
    timestamp: new Date().toISOString(),
  });
});

router.get('/gemini-status', requireAuth, requireRole('admin', 'responder'), (_req, res) => {
  res.json(getCachedGeminiStatus());
});

router.get('/supabase-status', requireAuth, requireRole('admin', 'responder'), async (_req, res) => {
  const status = await verifySupabaseConnection();
  res.json(status);
});

router.post('/verify-gemini', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res) => {
  const status = await verifyGeminiConnection();
  writeAuditLog({
    actorId: req.user!.id,
    actorRole: req.user!.primary_role,
    action: 'GEMINI_CONNECTION_VERIFIED',
    entityType: 'system',
    details: { status: status.status, connected: status.connected, model: status.model },
    ipAddress: req.ip,
  });
  res.json(status);
});

router.get('/dashboard', requireAuth, requireRole('admin', 'responder', 'hospital_admin'), async (_req, res, next) => {
  try {
    const [
      totalActive,
      criticalCount,
      verifiedCount,
      availableAmbulances,
      activeReliefVehicles,
      availableSupplies,
      pendingSupplyRequests,
      activeDeliveries,
      affectedDistricts,
    ] = await Promise.all([
      dbClient.queryOne<{ cnt: number | string }>(`SELECT COUNT(*) as cnt FROM emergency_incidents WHERE status != 'resolved'`),
      dbClient.queryOne<{ cnt: number | string }>(`SELECT COUNT(*) as cnt FROM emergency_incidents WHERE severity = 'critical' AND status != 'resolved'`),
      dbClient.queryOne<{ cnt: number | string }>(`SELECT COUNT(*) as cnt FROM emergency_incidents WHERE is_verified = ${dbSql.boolLit(true)}`),
      dbClient.queryOne<{ cnt: number | string }>(`SELECT COUNT(*) as cnt FROM delivery_vehicles WHERE vehicle_type = 'ambulance' AND status = 'available'`),
      dbClient.queryOne<{ cnt: number | string }>(`SELECT COUNT(*) as cnt FROM delivery_vehicles WHERE status IN ('assigned', 'on_the_way')`),
      dbClient.queryOne<{ total: number | string }>(`SELECT COALESCE(SUM(quantity_available), 0) as total FROM inventory`),
      dbClient.queryOne<{ cnt: number | string }>(`SELECT COUNT(*) as cnt FROM supply_requests WHERE status = 'pending'`),
      dbClient.queryOne<{ cnt: number | string }>(`SELECT COUNT(*) as cnt FROM delivery_assignments WHERE status IN ('assigned', 'on_the_way', 'arrived')`),
      dbClient.queryOne<{ cnt: number | string }>(`SELECT COUNT(DISTINCT district) as cnt FROM emergency_incidents WHERE status != 'resolved'`),
    ]);

    res.json({
      mode: env.appMode,
      metrics: {
        totalActiveIncidents: Number(totalActive?.cnt || 0),
        criticalIncidents: Number(criticalCount?.cnt || 0),
        verifiedEmergencies: Number(verifiedCount?.cnt || 0),
        availableAmbulances: Number(availableAmbulances?.cnt || 0),
        activeReliefVehicles: Number(activeReliefVehicles?.cnt || 0),
        availableSupplies: Number(availableSupplies?.total || 0),
        pendingSupplyRequests: Number(pendingSupplyRequests?.cnt || 0),
        activeDeliveries: Number(activeDeliveries?.cnt || 0),
        affectedDistricts: Number(affectedDistricts?.cnt || 0),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/users', requireAuth, requireRole('admin'), async (_req, res, next) => {
  try {
    const users = await dbClient.queryAll(
      `SELECT p.id, p.full_name, p.email, p.mobile_number, p.state, p.district, p.preferred_language,
              p.is_demo, p.created_at, ${dbSql.rolesAgg('ur.role')} as roles_csv
       FROM profiles p
       LEFT JOIN user_roles ur ON ur.user_id = p.id
       GROUP BY p.id
       ORDER BY p.created_at DESC`
    );
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id/role', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const { role } = z
      .object({
        role: z.enum(['citizen', 'responder', 'hospital_admin', 'supplier', 'driver', 'admin']),
      })
      .parse(req.body);
    const userId = String(req.params.id);
    const now = dbSql.now();

    await dbClient.transaction(async (tx) => {
      await tx.execute('DELETE FROM user_roles WHERE user_id = ?', [userId]);
      await tx.execute(
        'INSERT INTO user_roles (id, user_id, role, assigned_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [dbSql.newId(), userId, role, req.user!.id, now, now]
      );
    });

    writeAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.primary_role,
      action: 'USER_ROLE_UPDATED',
      entityType: 'user_roles',
      entityId: userId,
      details: { role },
    });

    res.json({ updated: true, userId, role });
  } catch (err) {
    next(err);
  }
});

router.get('/responders', requireAuth, requireRole('admin', 'responder'), async (_req, res, next) => {
  try {
    const responders = await dbClient.queryAll(
      `SELECT r.*, p.full_name, p.mobile_number, p.email
       FROM responders r
       JOIN profiles p ON p.id = r.user_id
       ORDER BY r.availability_status, r.unit_name`
    );
    res.json({ responders });
  } catch (err) {
    next(err);
  }
});

router.get('/rescue-assignments', requireAuth, requireRole('admin', 'responder'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const isResponderOnly = req.user!.roles.includes('responder') && !req.user!.roles.includes('admin');
    const query = `
      SELECT ra.*, i.incident_code, i.title as incident_title, i.category as incident_category,
             i.severity as incident_severity, i.address as incident_address,
             i.latitude as incident_lat, i.longitude as incident_lng,
             r.unit_name, p.full_name as responder_name, r.user_id as responder_user_id
      FROM rescue_assignments ra
      JOIN emergency_incidents i ON i.id = ra.incident_id
      JOIN responders r ON r.id = ra.responder_id
      JOIN profiles p ON p.id = r.user_id
      ${isResponderOnly ? 'WHERE r.user_id = ?' : ''}
      ORDER BY ra.created_at DESC
    `;
    const assignments = isResponderOnly
      ? await dbClient.queryAll(query, [req.user!.id])
      : await dbClient.queryAll(query);
    res.json({ assignments });
  } catch (err) {
    next(err);
  }
});

router.post('/rescue-assignments', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      incidentId: z.string().min(1),
      responderId: z.string().min(1),
      notes: z.string().max(500).optional(),
    });
    const data = schema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();

    await dbClient.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO rescue_assignments (id, incident_id, responder_id, assigned_by, status, notes, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'pending_acceptance', ?, ?, ?, ?)`,
        [
          id,
          data.incidentId,
          data.responderId,
          req.user!.id,
          data.notes || 'Assigned via Authority Command Center',
          dbSql.boolParam(env.appMode === 'demo'),
          now,
          now,
        ]
      );

      await tx.execute(`UPDATE emergency_incidents SET status = 'assigned', updated_at = ? WHERE id = ?`, [
        now,
        data.incidentId,
      ]);

      await tx.execute(`UPDATE responders SET availability_status = 'dispatched', updated_at = ? WHERE id = ?`, [
        now,
        data.responderId,
      ]);
    });

    await notifyUsersByRole(['responder'], {
      title: 'New Rescue Dispatch Assignment',
      message: 'You have been assigned to an emergency incident. Please accept and proceed.',
      category: 'rescue',
      relatedEntityType: 'rescue_assignments',
      relatedEntityId: id,
    });

    const created = await dbClient.queryOne('SELECT * FROM rescue_assignments WHERE id = ?', [id]);
    emitRealtimeEvent('rescue:assigned', created);
    res.status(201).json({ assignment: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/rescue-assignments/:id/status', requireAuth, requireRole('responder', 'admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      status: z.enum(['accepted', 'en_route', 'on_scene', 'completed', 'escalated']),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
    });
    const data = schema.parse(req.body);
    const id = String(req.params.id);
    const existing = await dbClient.queryOne<{ incident_id: string; responder_id: string }>(
      'SELECT incident_id, responder_id FROM rescue_assignments WHERE id = ?',
      [id]
    );

    if (!existing) {
      res.status(404).json({ error: 'Rescue assignment not found' });
      return;
    }

    const now = dbSql.now();
    await dbClient.transaction(async (tx) => {
      await tx.execute(
        `UPDATE rescue_assignments
         SET status = ?, escalated_at = CASE WHEN ? = 'escalated' THEN ? ELSE escalated_at END, updated_at = ?
         WHERE id = ?`,
        [data.status, data.status, now, now, id]
      );

      if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        await tx.execute('UPDATE responders SET latitude = ?, longitude = ?, updated_at = ? WHERE id = ?', [
          data.latitude,
          data.longitude,
          now,
          existing.responder_id,
        ]);
      }

      if (data.status === 'on_scene' || data.status === 'en_route' || data.status === 'accepted') {
        await tx.execute(`UPDATE emergency_incidents SET status = 'in_progress', updated_at = ? WHERE id = ?`, [
          now,
          existing.incident_id,
        ]);
      } else if (data.status === 'completed') {
        await tx.execute(`UPDATE emergency_incidents SET status = 'resolved', updated_at = ? WHERE id = ?`, [
          now,
          existing.incident_id,
        ]);
        await tx.execute(`UPDATE responders SET availability_status = 'available', updated_at = ? WHERE id = ?`, [
          now,
          existing.responder_id,
        ]);
      }
    });

    const updated = await dbClient.queryOne('SELECT * FROM rescue_assignments WHERE id = ?', [id]);
    emitRealtimeEvent('rescue:updated', updated);
    res.json({ assignment: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics', requireAuth, requireRole('admin', 'responder', 'hospital_admin'), async (_req, res, next) => {
  try {
    const [byCategory, byDistrict, bySeverity, supplyByCategory, deliveryStats] = await Promise.all([
      dbClient.queryAll('SELECT category as name, COUNT(*) as count FROM emergency_incidents GROUP BY category'),
      dbClient.queryAll('SELECT district as name, COUNT(*) as count FROM emergency_incidents GROUP BY district ORDER BY count DESC LIMIT 10'),
      dbClient.queryAll('SELECT severity as name, COUNT(*) as count FROM emergency_incidents GROUP BY severity'),
      dbClient.queryAll('SELECT item_category as name, SUM(quantity_available) as available, SUM(quantity_reserved) as reserved FROM inventory GROUP BY item_category'),
      dbClient.queryAll('SELECT status as name, COUNT(*) as count FROM delivery_assignments GROUP BY status'),
    ]);

    res.json({
      mode: env.appMode,
      byCategory,
      byDistrict,
      bySeverity,
      supplyByCategory,
      deliveryStats,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', requireAuth, requireRole('admin'), async (_req, res, next) => {
  try {
    const logs = await dbClient.queryAll(
      `SELECT al.*, p.full_name as actor_name
       FROM audit_logs al
       LEFT JOIN profiles p ON p.id = al.actor_id
       ORDER BY al.created_at DESC LIMIT 100`
    );
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

export default router;
