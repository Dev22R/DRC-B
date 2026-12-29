import http from 'node:http';
import app from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDB, disconnectDB } from './config/db.js';
import { getRedis, disconnectRedis } from './config/redis.js';
import { initSocket } from './sockets/index.js';
import { startCleanupCron, stopCleanupCron } from './jobs/cleanupExpired.js';

async function bootstrap() {
  // Optional Redis (gracefully falls back in dev if REDIS_URL is empty)
  getRedis();

  // Attempt DB connection (won't crash health check before DATABASE_URL is configured)
  await connectDB();

  const server = http.createServer(app);
  initSocket(server);
  startCleanupCron();

  server.listen(env.PORT, () => {
    logger.info(
      `🚀 DRC Backend running at http://localhost:${env.PORT} (${env.NODE_ENV}) | storage=${env.STORAGE_PROVIDER} | email=${env.EMAIL_PROVIDER}`
    );
  });

  const shutdown = async (signal) => {
    logger.info(`${signal} received — shutting down gracefully...`);
    stopCleanupCron();
    server.close(async () => {
      await disconnectRedis();
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error({ err }, 'Fatal startup error');
  process.exit(1);
});
