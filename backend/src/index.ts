import http from 'node:http';
import jwt from 'jsonwebtoken';
import { env } from './config/env.js';
import { getDb } from './db/index.js';
import { isPostgresActive } from './db/client.js';
import { closePgPool, testPostgresConnection } from './db/pgClient.js';
import { seedDemoData } from './db/seed.js';
import { createApp, isOriginAllowed } from './app.js';
import { setSocketServer } from './services/external/notifications.js';

const app = createApp();

if (env.appMode === 'demo' && env.nodeEnv !== 'test' && process.env.VERCEL) {
  try {
    seedDemoData(getDb());
  } catch (err) {
    console.error('Vercel demo SQLite initialization failed:', err instanceof Error ? err.message : err);
  }
}

export default app;

async function bootstrap() {
  if (isPostgresActive()) {
    const pgStatus = await testPostgresConnection();
    if (!pgStatus.connected) {
      console.error(`PostgreSQL connection warning: ${pgStatus.error}`);
    } else {
      console.log(`Connected to Supabase PostgreSQL (${pgStatus.serverTime})`);
    }
  } else if (env.appMode === 'demo') {
    const store = getDb();
    seedDemoData(store);
  }

  const { Server: SocketIOServer } = await import('socket.io');
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) callback(null, true);
        else callback(new Error('Socket origin not allowed'));
      },
      credentials: true,
    },
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token || typeof token !== 'string') {
      return next();
    }
    try {
      const payload = jwt.verify(token, env.jwtSecret) as { sub: string; roles?: string[] };
      socket.data.userId = payload.sub;
      socket.data.roles = payload.roles || [];
    } catch {
      // Unauthenticated sockets do not join private user/role rooms
    }
    next();
  });

  io.on('connection', (socket) => {
    if (socket.data.userId) {
      socket.join(`user:${socket.data.userId}`);
      const roles = (socket.data.roles as string[]) || [];
      for (const r of roles) {
        socket.join(`role:${r}`);
      }
    }
  });

  setSocketServer(io);

  server.listen(env.port, '0.0.0.0', () => {
    console.log(
      `RAKSHA AI Backend listening on 0.0.0.0:${env.port} [mode=${env.appMode}, db=${isPostgresActive() ? 'postgresql' : 'sqlite'}]`
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    io.close();
    server.close(async () => {
      await closePgPool();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

if (!process.env.VERCEL) {
  bootstrap().catch((err) => {
    console.error('Fatal startup error:', err);
    process.exit(1);
  });
}
