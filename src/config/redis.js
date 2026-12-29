import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

let redis = null;

export function getRedis() {
  if (redis) return redis;
  if (!env.REDIS_URL) {
    logger.info('REDIS_URL not set — running with in-memory fallback (dev mode)');
    return null;
  }

  redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: true,
  });

  redis.on('connect', () => logger.info('Redis connected'));
  redis.on('error', (err) => logger.warn({ err: err.message }, 'Redis error'));

  redis.connect().catch((err) => {
    logger.warn({ err: err.message }, 'Redis initial connection failed');
  });

  return redis;
}

export async function disconnectRedis() {
  if (redis) {
    await redis.quit();
    redis = null;
    logger.info('Redis disconnected');
  }
}
