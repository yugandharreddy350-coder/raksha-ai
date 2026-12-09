import { Router } from 'express';
import { env } from '../config/env.js';
import { dbClient } from '../db/client.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { fetchCurrentWeather } from '../services/external/openWeather.js';

const router = Router();

router.get('/current', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const lat = req.query.lat ? Number(req.query.lat) : undefined;
    const lng = req.query.lng ? Number(req.query.lng) : undefined;
    const weather = await fetchCurrentWeather(
      Number.isFinite(lat) ? lat : null,
      Number.isFinite(lng) ? lng : null
    );
    res.json(weather);
  } catch (err) {
    next(err);
  }
});

router.get('/alerts', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const state = (req.query.state as string) || '';
    const alerts = state
      ? await dbClient.queryAll(
          'SELECT * FROM weather_alerts WHERE LOWER(state) = LOWER(?) ORDER BY fetched_at DESC',
          [state]
        )
      : await dbClient.queryAll('SELECT * FROM weather_alerts ORDER BY fetched_at DESC');

    res.json({ mode: env.appMode, alerts });
  } catch (err) {
    next(err);
  }
});

export default router;
