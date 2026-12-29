import { logger } from './logger.js';

let prisma = null;

export { prisma };

export async function connectDB() {
  try {
    const pkg = await import('@prisma/client');
    const PrismaClient = pkg.PrismaClient ?? pkg.default?.PrismaClient;

    if (!PrismaClient) {
      logger.warn(
        'PrismaClient is not generated yet. Set DATABASE_URL in .env and run `npm run db:generate`.'
      );
      return false;
    }

    prisma = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });

    await prisma.$connect();
    logger.info('PostgreSQL connected via Prisma');
    return true;
  } catch (err) {
    logger.warn(
      { err: err.message },
      'PostgreSQL not connected yet (server still running in dev mode for health check).'
    );
    return false;
  }
}

export async function disconnectDB() {
  if (prisma) {
    await prisma.$disconnect();
    prisma = null;
    logger.info('PostgreSQL disconnected');
  }
}
