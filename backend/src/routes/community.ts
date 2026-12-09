import { Router } from 'express';
import { z } from 'zod';
import { dbClient, dbSql } from '../db/client.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/volunteers', requireAuth, async (_req, res, next) => {
  try {
    const volunteers = await dbClient.queryAll(
      `SELECT v.*, p.full_name
       FROM volunteers v
       JOIN profiles p ON p.id = v.user_id
       ORDER BY v.created_at DESC`
    );
    res.json({ volunteers });
  } catch (err) {
    next(err);
  }
});

router.post('/volunteers', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      skills: z.array(z.string().min(2).max(60)).min(1),
      state: z.string().optional(),
      district: z.string().optional(),
      availability: z.string().default('available'),
    });
    const data = schema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();

    await dbClient.execute(
      `INSERT INTO volunteers (id, user_id, skills, state, district, availability, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user!.id,
        JSON.stringify(data.skills),
        data.state || req.user!.state,
        data.district || req.user!.district,
        data.availability,
        now,
        now,
      ]
    );

    res.status(201).json({ volunteer: await dbClient.queryOne('SELECT * FROM volunteers WHERE id = ?', [id]) });
  } catch (err) {
    next(err);
  }
});

router.get('/donations', requireAuth, async (_req, res, next) => {
  try {
    const donations = await dbClient.queryAll(
      `SELECT d.*, p.full_name as donor_name
       FROM community_donations d
       JOIN profiles p ON p.id = d.donor_id
       ORDER BY d.created_at DESC`
    );
    res.json({ donations });
  } catch (err) {
    next(err);
  }
});

router.post('/donations', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      itemName: z.string().min(2).max(120),
      quantity: z.number().int().positive().max(100000),
      unit: z.string().min(1).max(30),
      pickupAddress: z.string().min(4).max(300),
      state: z.string().optional(),
      district: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const id = dbSql.newId();
    const now = dbSql.now();

    await dbClient.execute(
      `INSERT INTO community_donations (id, donor_id, item_name, quantity, unit, pickup_address, state, district, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pledged', ?, ?)`,
      [
        id,
        req.user!.id,
        data.itemName,
        data.quantity,
        data.unit,
        data.pickupAddress,
        data.state || req.user!.state,
        data.district || req.user!.district,
        now,
        now,
      ]
    );

    res.status(201).json({ donation: await dbClient.queryOne('SELECT * FROM community_donations WHERE id = ?', [id]) });
  } catch (err) {
    next(err);
  }
});

export default router;
