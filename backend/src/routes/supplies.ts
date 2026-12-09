import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { dbClient, dbSql } from '../db/client.js';
import { InventoryRecord, SupplyOrderRecord, SupplyRequestRecord } from '../db/types.js';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { writeAuditLog } from '../middleware/sanitize.js';
import { emitRealtimeEvent, notifyUsersByRole } from '../services/external/notifications.js';

const router = Router();

router.get('/inventory', requireAuth, async (_req, res, next) => {
  try {
    const items = await dbClient.queryAll<InventoryRecord>(
      `SELECT i.*, w.name as warehouse_name, w.supplier_id, w.state, w.district, w.latitude, w.longitude,
              s.organization_name as supplier_name
       FROM inventory i
       JOIN warehouses w ON w.id = i.warehouse_id
       JOIN suppliers s ON s.id = w.supplier_id
       ORDER BY i.item_category, i.item_name`
    );

    const shortages = items.filter((item) => item.quantity_available <= item.reorder_threshold);
    res.json({ mode: env.appMode, inventory: items, shortages });
  } catch (err) {
    next(err);
  }
});

router.get('/warehouses', requireAuth, async (_req, res, next) => {
  try {
    const warehouses = await dbClient.queryAll(
      `SELECT w.*, s.organization_name as supplier_name, s.user_id as supplier_user_id
       FROM warehouses w
       JOIN suppliers s ON s.id = w.supplier_id
       ORDER BY w.created_at DESC`
    );
    res.json({ warehouses });
  } catch (err) {
    next(err);
  }
});

router.post('/warehouses', requireAuth, requireRole('supplier', 'admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(160),
      address: z.string().min(4).max(300),
      state: z.string().min(2).max(80),
      district: z.string().min(2).max(80),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      supplierId: z.string().optional(),
    });
    const data = schema.parse(req.body);
    let supplierId = data.supplierId;

    if (!supplierId) {
      const sup = await dbClient.queryOne<{ id: string }>(
        'SELECT id FROM suppliers WHERE user_id = ?',
        [req.user!.id]
      );
      if (!sup) {
        res.status(400).json({ error: 'Supplier profile not found for this user.' });
        return;
      }
      supplierId = sup.id;
    }

    const id = dbSql.newId();
    const now = dbSql.now();
    await dbClient.execute(
      `INSERT INTO warehouses (id, supplier_id, name, address, state, district, latitude, longitude, is_active, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        supplierId,
        data.name,
        data.address,
        data.state,
        data.district,
        data.latitude,
        data.longitude,
        dbSql.boolParam(true),
        dbSql.boolParam(env.appMode === 'demo'),
        now,
        now,
      ]
    );

    res.status(201).json({ warehouse: await dbClient.queryOne('SELECT * FROM warehouses WHERE id = ?', [id]) });
  } catch (err) {
    next(err);
  }
});

router.post('/inventory', requireAuth, requireRole('supplier', 'admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      warehouseId: z.string().min(1),
      itemCategory: z.string().min(2).max(60),
      itemName: z.string().min(2).max(140),
      unit: z.string().min(1).max(30),
      quantityAvailable: z.number().int().nonnegative(),
      reorderThreshold: z.number().int().nonnegative().default(50),
    });
    const data = schema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();

    await dbClient.execute(
      `INSERT INTO inventory (id, warehouse_id, item_category, item_name, unit, quantity_available, quantity_reserved, reorder_threshold, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      [
        id,
        data.warehouseId,
        data.itemCategory,
        data.itemName,
        data.unit,
        data.quantityAvailable,
        data.reorderThreshold,
        dbSql.boolParam(env.appMode === 'demo'),
        now,
        now,
      ]
    );

    res.status(201).json({ item: await dbClient.queryOne('SELECT * FROM inventory WHERE id = ?', [id]) });
  } catch (err) {
    next(err);
  }
});

router.patch('/inventory/:id', requireAuth, requireRole('supplier', 'admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      quantityAvailable: z.number().int().nonnegative(),
      reorderThreshold: z.number().int().nonnegative().optional(),
    });
    const data = schema.parse(req.body);
    const id = String(req.params.id);
    const existing = await dbClient.queryOne<InventoryRecord>('SELECT * FROM inventory WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Inventory item not found' });
      return;
    }

    const now = dbSql.now();
    await dbClient.execute(
      'UPDATE inventory SET quantity_available = ?, reorder_threshold = ?, updated_at = ? WHERE id = ?',
      [data.quantityAvailable, data.reorderThreshold ?? existing.reorder_threshold, now, id]
    );

    writeAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.primary_role,
      action: 'INVENTORY_UPDATED',
      entityType: 'inventory',
      entityId: id,
      details: { previousQty: existing.quantity_available, newQty: data.quantityAvailable },
    });

    res.json({ item: await dbClient.queryOne('SELECT * FROM inventory WHERE id = ?', [id]) });
  } catch (err) {
    next(err);
  }
});

router.get('/supply-requests', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const isPrivileged = req.user!.roles.some((r) => ['admin', 'supplier', 'responder'].includes(r));
    const requests = isPrivileged
      ? await dbClient.queryAll(
          `SELECT sr.*, p.full_name as requester_name
           FROM supply_requests sr
           LEFT JOIN profiles p ON p.id = sr.requester_id
           ORDER BY sr.created_at DESC`
        )
      : await dbClient.queryAll(
          'SELECT * FROM supply_requests WHERE requester_id = ? ORDER BY created_at DESC',
          [req.user!.id]
        );
    res.json({ supplyRequests: requests });
  } catch (err) {
    next(err);
  }
});

router.post('/supply-requests', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      incidentId: z.string().nullable().optional(),
      itemCategory: z.string().min(2).max(60),
      itemName: z.string().min(2).max(140),
      quantityRequested: z.number().int().positive().max(100000),
      unit: z.string().min(1).max(30).default('units'),
      priority: z.enum(['critical', 'high', 'medium', 'low']).default('high'),
      deliveryAddress: z.string().min(4).max(300),
      latitude: z.number().min(-90).max(90).nullable().optional(),
      longitude: z.number().min(-180).max(180).nullable().optional(),
      state: z.string().optional(),
      district: z.string().optional(),
      notes: z.string().max(1000).optional(),
    });
    const data = schema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();

    await dbClient.execute(
      `INSERT INTO supply_requests (
        id, incident_id, requester_id, item_category, item_name, quantity_requested,
        unit, priority, delivery_address, latitude, longitude, state, district,
        status, notes, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
      [
        id,
        data.incidentId || null,
        req.user!.id,
        data.itemCategory,
        data.itemName,
        data.quantityRequested,
        data.unit,
        data.priority,
        data.deliveryAddress,
        data.latitude ?? null,
        data.longitude ?? null,
        data.state || req.user!.state,
        data.district || req.user!.district,
        data.notes || null,
        dbSql.boolParam(env.appMode === 'demo'),
        now,
        now,
      ]
    );

    await notifyUsersByRole(['admin', 'supplier'], {
      title: `New Supply Request: ${data.itemName}`,
      message: `${data.quantityRequested} ${data.unit} requested in ${data.district || req.user!.district}.`,
      category: 'supply',
      relatedEntityType: 'supply_requests',
      relatedEntityId: id,
    });

    const created = await dbClient.queryOne('SELECT * FROM supply_requests WHERE id = ?', [id]);
    emitRealtimeEvent('supply:request_created', created);
    res.status(201).json({ supplyRequest: created });
  } catch (err) {
    next(err);
  }
});

router.get('/supply-orders', requireAuth, async (_req, res, next) => {
  try {
    const orders = await dbClient.queryAll(
      `SELECT so.*, i.item_name, i.unit, w.name as warehouse_name,
              s.organization_name as supplier_name, sr.delivery_address
       FROM supply_orders so
       JOIN inventory i ON i.id = so.inventory_id
       JOIN warehouses w ON w.id = so.warehouse_id
       JOIN suppliers s ON s.id = so.supplier_id
       JOIN supply_requests sr ON sr.id = so.supply_request_id
       ORDER BY so.created_at DESC`
    );
    res.json({ supplyOrders: orders });
  } catch (err) {
    next(err);
  }
});

router.post('/supply-orders', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      supplyRequestId: z.string().min(1),
      inventoryId: z.string().min(1),
      quantityAllocated: z.number().int().positive(),
    });
    const data = schema.parse(req.body);
    const orderId = dbSql.newId();
    const orderCode = `ORD-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const now = dbSql.now();

    await dbClient.transaction(async (tx) => {
      const sr = await tx.queryOne<SupplyRequestRecord>('SELECT * FROM supply_requests WHERE id = ?', [
        data.supplyRequestId,
      ]);
      if (!sr) {
        const err = new Error('Supply request not found') as Error & { statusCode?: number };
        err.statusCode = 404;
        throw err;
      }

      const inv = await tx.queryOne<InventoryRecord & { supplier_id: string }>(
        `SELECT i.*, w.supplier_id
         FROM inventory i
         JOIN warehouses w ON w.id = i.warehouse_id
         WHERE i.id = ?`,
        [data.inventoryId]
      );

      if (!inv) {
        const err = new Error('Inventory item not found') as Error & { statusCode?: number };
        err.statusCode = 404;
        throw err;
      }

      if (inv.quantity_available < data.quantityAllocated) {
        const err = new Error(
          `Insufficient inventory for ${inv.item_name}: requested ${data.quantityAllocated}, available ${inv.quantity_available}.`
        ) as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }

      await tx.execute(
        `UPDATE inventory
         SET quantity_available = quantity_available - ?,
             quantity_reserved = quantity_reserved + ?,
             updated_at = ?
         WHERE id = ?`,
        [data.quantityAllocated, data.quantityAllocated, now, data.inventoryId]
      );

      await tx.execute(
        `INSERT INTO supply_orders (
          id, order_code, supply_request_id, supplier_id, warehouse_id, inventory_id,
          quantity_allocated, approved_by, status, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?)`,
        [
          orderId,
          orderCode,
          data.supplyRequestId,
          inv.supplier_id,
          inv.warehouse_id,
          data.inventoryId,
          data.quantityAllocated,
          req.user!.id,
          dbSql.boolParam(env.appMode === 'demo'),
          now,
          now,
        ]
      );

      await tx.execute(`UPDATE supply_requests SET status = 'allocated', updated_at = ? WHERE id = ?`, [
        now,
        data.supplyRequestId,
      ]);
    });

    await notifyUsersByRole(['supplier', 'driver'], {
      title: `Supply Order Approved: ${orderCode}`,
      message: `${data.quantityAllocated} units allocated and ready for supplier acceptance & dispatch.`,
      category: 'supply',
      relatedEntityType: 'supply_orders',
      relatedEntityId: orderId,
    });

    writeAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.primary_role,
      action: 'SUPPLY_ORDER_ALLOCATED',
      entityType: 'supply_orders',
      entityId: orderId,
      details: data,
    });

    const created = await dbClient.queryOne('SELECT * FROM supply_orders WHERE id = ?', [orderId]);
    emitRealtimeEvent('supply:order_created', created);
    res.status(201).json({ supplyOrder: created });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/supply-orders/:id',
  requireAuth,
  requireRole('supplier', 'admin', 'driver'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        status: z.enum([
          'approved',
          'accepted_by_supplier',
          'dispatched',
          'in_transit',
          'delivered',
          'cancelled',
        ]),
      });
      const data = schema.parse(req.body);
      const orderId = String(req.params.id);
      const existing = await dbClient.queryOne<SupplyOrderRecord>(
        'SELECT * FROM supply_orders WHERE id = ?',
        [orderId]
      );

      if (!existing) {
        res.status(404).json({ error: 'Supply order not found' });
        return;
      }

      const now = dbSql.now();
      await dbClient.transaction(async (tx) => {
        await tx.execute('UPDATE supply_orders SET status = ?, updated_at = ? WHERE id = ?', [
          data.status,
          now,
          orderId,
        ]);

        if (data.status === 'delivered') {
          await tx.execute(`UPDATE supply_requests SET status = 'delivered', updated_at = ? WHERE id = ?`, [
            now,
            existing.supply_request_id,
          ]);
          await tx.execute(
            `UPDATE inventory SET quantity_reserved = ${dbSql.greatestZero('quantity_reserved - ?')}, updated_at = ? WHERE id = ?`,
            [existing.quantity_allocated, now, existing.inventory_id]
          );
        } else if (data.status === 'cancelled' && existing.status !== 'cancelled') {
          await tx.execute(
            `UPDATE inventory
             SET quantity_available = quantity_available + ?,
                 quantity_reserved = ${dbSql.greatestZero('quantity_reserved - ?')},
                 updated_at = ?
             WHERE id = ?`,
            [existing.quantity_allocated, existing.quantity_allocated, now, existing.inventory_id]
          );
        }
      });

      const updated = await dbClient.queryOne('SELECT * FROM supply_orders WHERE id = ?', [orderId]);
      emitRealtimeEvent('supply:order_updated', updated);
      res.json({ supplyOrder: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
