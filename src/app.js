import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { allowedOrigins, env, isProd } from './config/env.js';
import { logger } from './config/logger.js';
import { prisma } from './config/db.js';
import { apiLimiter } from './middlewares/rateLimit.js';
import { errorHandler, notFoundHandler } from './middlewares/error.js';
import { forbidden } from './utils/errors.js';
import swaggerRoutes from './docs/swaggerRoutes.js';
import authRoutes from './modules/auth/auth.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import keysRoutes from './modules/keys/keys.routes.js';
import conversationsRoutes from './modules/conversations/conversations.routes.js';
import mediaRoutes from './modules/media/media.routes.js';
import storiesRoutes from './modules/stories/stories.routes.js';
import snapsRoutes from './modules/snaps/snaps.routes.js';
import streaksRoutes from './modules/streaks.routes.js';
import pushRoutes from './modules/push/push.routes.js';

const app = express();

// Trust reverse proxy (Railway / Render / Cloudflare)
app.set('trust proxy', 1);

// Security headers
app.use(helmet());

// Shared CORS check (Express + Socket.IO)
const corsOrigins = new Set([
  ...allowedOrigins,
  `http://localhost:${env.PORT}`,
  `http://127.0.0.1:${env.PORT}`,
]);

const isDevLanOrigin = (origin) =>
  !isProd && /^http:\/\/(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)[\d.]+:\d+$/.test(origin);

export function isOriginAllowed(origin) {
  return !origin || corsOrigins.has(origin) || isDevLanOrigin(origin);
}

app.use(
  cors({
    origin(origin, callback) {
      if (isOriginAllowed(origin)) {
        return callback(null, true);
      }
      return callback(forbidden(`Origin not allowed by CORS: ${origin}`));
    },
    credentials: true,
  })
);

// Body parsing, cookies, compression
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(compression());

// Structured HTTP logging
app.use(
  pinoHttp({
    logger,
    autoLogging: {
      ignore: (req) => req.url === '/api/health',
    },
  })
);

// Swagger UI (/api/docs) & raw OpenAPI JSON (/api/docs.json) — disabled in production
if (!isProd) {
  app.use('/api', swaggerRoutes);
}

// Health check (placed BEFORE global rate limiter so UptimeRobot/monitors never get 429)
app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    service: 'dcr-backend',
    environment: env.NODE_ENV,
    storageProvider: env.STORAGE_PROVIDER,
    emailProvider: env.EMAIL_PROVIDER,
    prismaReady: Boolean(prisma),
    timestamp: new Date().toISOString(),
  });
});

// Global rate limit
app.use('/api', apiLimiter);

// Feature routes
app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/keys', keysRoutes);
app.use('/api/conversations', conversationsRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/stories', storiesRoutes);
app.use('/api/snaps', snapsRoutes);
app.use('/api/streaks', streaksRoutes);
app.use('/api/push', pushRoutes);

// 404 & global error handler
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
