import cron from 'node-cron';
import { prisma } from '../config/db.js';
import { storage } from '../config/storage.js';
import { logger } from '../config/logger.js';

let cleanupTask = null;

/**
 * Permanently purges:
 *  - Expired 24h Stories + their encrypted .enc blobs
 *  - Expired OR opened-and-stale (>5m) Snaps + their .enc blobs
 *  - Expired Email OTPs & expired/revoked Refresh Tokens
 */
export async function runCleanupOnce() {
  if (!prisma) return;
  const now = new Date();
  const staleSnapCutoff = new Date(now.getTime() - 5 * 60 * 1000);

  try {
    // 1. Expired Stories
    const expiredStories = await prisma.story.findMany({
      where: { expiresAt: { lte: now } },
      select: { id: true, objectKey: true },
      take: 100,
    });
    for (const story of expiredStories) {
      await storage.deleteObject(story.objectKey).catch((err) => {
        logger.warn({ err: err.message, key: story.objectKey }, 'Cleanup story blob failed');
      });
    }
    if (expiredStories.length > 0) {
      await prisma.story.deleteMany({
        where: { id: { in: expiredStories.map((s) => s.id) } },
      });
    }

    // 2. Expired or opened-and-stale Snaps
    const expiredSnaps = await prisma.snap.findMany({
      where: {
        OR: [
          { expiresAt: { lte: now } },
          { isOpened: true, openedAt: { lte: staleSnapCutoff } },
        ],
      },
      select: { id: true, objectKey: true },
      take: 100,
    });
    for (const snap of expiredSnaps) {
      await storage.deleteObject(snap.objectKey).catch((err) => {
        logger.warn({ err: err.message, key: snap.objectKey }, 'Cleanup snap blob failed');
      });
    }
    if (expiredSnaps.length > 0) {
      await prisma.snap.deleteMany({
        where: { id: { in: expiredSnaps.map((s) => s.id) } },
      });
    }

    // 3. Expired Email OTPs & Refresh Tokens
    const otps = await prisma.emailOtp.deleteMany({
      where: { expiresAt: { lte: now } },
    });
    const tokens = await prisma.refreshToken.deleteMany({
      where: {
        OR: [{ expiresAt: { lte: now } }, { revokedAt: { not: null } }],
      },
    });

    if (expiredStories.length || expiredSnaps.length || otps.count || tokens.count) {
      logger.info(
        {
          storiesDeleted: expiredStories.length,
          snapsDeleted: expiredSnaps.length,
          otpsPurged: otps.count,
          tokensPurged: tokens.count,
        },
        'Cleanup worker purged expired records & blobs'
      );
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'Cleanup worker run failed');
  }
}

export function startCleanupCron() {
  if (cleanupTask) return cleanupTask;
  // Every 10 minutes
  cleanupTask = cron.schedule('*/10 * * * *', () => {
    runCleanupOnce();
  });
  logger.info('Cleanup cron scheduled (every 10 minutes)');
  return cleanupTask;
}

export function stopCleanupCron() {
  if (cleanupTask) {
    cleanupTask.stop();
    cleanupTask = null;
  }
}
