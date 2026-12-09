import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { isPostgresActive } from './db/client.js';
import { verifySupabaseConnection } from './db/index.js';
import { testPostgresConnection } from './db/pgClient.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { sanitizeBodyMiddleware } from './middleware/sanitize.js';
import { errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/auth.js';
import locationRoutes from './routes/location.js';
import incidentsRoutes from './routes/incidents.js';
import servicesRoutes from './routes/services.js';
import aiRoutes from './routes/ai.js';
import suppliesRoutes from './routes/supplies.js';
import vehiclesRoutes from './routes/vehicles.js';
import routesRouter from './routes/routes.js';
import weatherRoutes from './routes/weather.js';
import notificationsRoutes from './routes/notifications.js';
import communityRoutes from './routes/community.js';
import adminRoutes from './routes/admin.js';

export function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true; // server-to-server / curl / health checks
  const normalized = origin.replace(/\/$/, '');
  if (env.corsOrigins.includes(normalized)) return true;
  if (process.env.ALLOW_VERCEL_PREVIEWS === 'true' && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(normalized)) {
    return true;
  }
  return false;
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          const corsErr = new Error('Origin not allowed by CORS') as Error & { statusCode?: number };
          corsErr.statusCode = 403;
          callback(corsErr);
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 86400,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(sanitizeBodyMiddleware);

  // Lightweight production request logging without secrets
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (env.nodeEnv !== 'test') {
        console.log(
          JSON.stringify({
            ts: new Date().toISOString(),
            method: req.method,
            path: req.path,
            status: res.statusCode,
            ms: Date.now() - start,
          })
        );
      }
    });
    next();
  });

  app.use('/api', apiLimiter);

  const healthHandler = async (_req: express.Request, res: express.Response) => {
    const pg = isPostgresActive() ? await testPostgresConnection() : null;
    const healthy = !isPostgresActive() || Boolean(pg?.connected);
    res.status(healthy ? 200 : 503).json({
      service: 'RAKSHA AI Backend',
      status: healthy ? 'healthy' : 'degraded',
      mode: env.appMode,
      database: isPostgresActive() ? 'supabase_postgresql' : 'local_sqlite_demo',
      postgresConnected: pg ? pg.connected : null,
      timestamp: new Date().toISOString(),
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  app.get('/api/supabase/health', async (_req: express.Request, res: express.Response) => {
    const result = await verifySupabaseConnection();
    res.status(result.connected ? 200 : 503).json({
      service: 'RAKSHA AI Supabase Connection',
      ...result,
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/location', locationRoutes);
  app.use('/api/incidents', incidentsRoutes);
  app.use('/api/services', servicesRoutes);
  app.use('/api', servicesRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api', suppliesRoutes);
  app.use('/api', vehiclesRoutes);
  app.use('/api/routes', routesRouter);
  app.use('/api/weather', weatherRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/community', communityRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(errorHandler);
  return app;
}
