import { Router } from 'express';
import { dbClient, dbSql } from '../db/client.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const notifications = await dbClient.queryAll(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60',
      [req.user!.id]
    );
    const unreadRow = await dbClient.queryOne<{ cnt: number | string }>(
      `SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ? AND is_read = ${dbSql.boolLit(false)}`,
      [req.user!.id]
    );

    res.json({
      notifications,
      unreadCount: Number(unreadRow?.cnt || 0),
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    const result = await dbClient.execute(
      `UPDATE notifications SET is_read = ${dbSql.boolLit(true)}, updated_at = ? WHERE id = ? AND user_id = ?`,
      [dbSql.now(), id, req.user!.id]
    );

    if (result.changes === 0) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    res.json({ updated: true });
  } catch (err) {
    next(err);
  }
});

router.post('/read-all', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    await dbClient.execute(
      `UPDATE notifications SET is_read = ${dbSql.boolLit(true)}, updated_at = ? WHERE user_id = ?`,
      [dbSql.now(), req.user!.id]
    );
    res.json({ updated: true });
  } catch (err) {
    next(err);
  }
});

export default router;
