import { prisma } from '../../config/db.js';
import { storage } from '../../config/storage.js';
import { logger } from '../../config/logger.js';
import { badRequest, forbidden, notFound } from '../../utils/errors.js';

const SNAP_TTL_MS = 24 * 60 * 60 * 1000;
const STREAK_WINDOW_MS = 24 * 60 * 60 * 1000;
const STREAK_AT_RISK_MS = 4 * 60 * 60 * 1000;

function orderedPair(id1, id2) {
  return id1 < id2 ? [id1, id2, true] : [id2, id1, false];
}

export async function sendSnap(senderId, payload) {
  if (senderId === payload.receiverId) {
    throw badRequest('Cannot send a snap to yourself');
  }

  const receiver = await prisma.user.findUnique({
    where: { id: payload.receiverId },
    select: { id: true },
  });
  if (!receiver) throw notFound('Receiver not found');

  const now = new Date();
  const expiresAt = new Date(now.getTime() + SNAP_TTL_MS);

  const [userAId, userBId, senderIsA] = orderedPair(senderId, payload.receiverId);

  const [snap, streak] = await prisma.$transaction(async (tx) => {
    const createdSnap = await tx.snap.create({
      data: {
        senderId,
        receiverId: payload.receiverId,
        objectKey: payload.objectKey,
        iv: payload.iv,
        encryptedMeta: payload.encryptedMeta,
        viewTimerSec: payload.viewTimerSec,
        expiresAt,
      },
      select: {
        id: true,
        senderId: true,
        receiverId: true,
        viewTimerSec: true,
        isOpened: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    // Privacy-preserving Streak metadata update (server never sees the photo!)
    let currentStreak = await tx.streak.findUnique({
      where: { userAId_userBId: { userAId, userBId } },
    });

    if (!currentStreak) {
      currentStreak = await tx.streak.create({
        data: {
          userAId,
          userBId,
          streakCount: 0,
          lastSnapFromA: senderIsA ? now : null,
          lastSnapFromB: senderIsA ? null : now,
        },
      });
    } else {
      const otherLast = senderIsA
        ? currentStreak.lastSnapFromB
        : currentStreak.lastSnapFromA;
      const ownLast = senderIsA
        ? currentStreak.lastSnapFromA
        : currentStreak.lastSnapFromB;

      const bothActiveInWindow =
        otherLast && now.getTime() - otherLast.getTime() <= STREAK_WINDOW_MS;
      const ownExpired =
        !ownLast || now.getTime() - ownLast.getTime() > STREAK_WINDOW_MS;

      let nextCount = currentStreak.streakCount;
      if (bothActiveInWindow) {
        if (currentStreak.streakCount === 0 || ownExpired) {
          nextCount = currentStreak.streakCount + 1;
        }
      } else if (otherLast && now.getTime() - otherLast.getTime() > STREAK_WINDOW_MS * 2) {
        // Missed streak window -> reset
        nextCount = 0;
      }

      currentStreak = await tx.streak.update({
        where: { id: currentStreak.id },
        data: {
          streakCount: nextCount,
          lastSnapFromA: senderIsA ? now : currentStreak.lastSnapFromA,
          lastSnapFromB: senderIsA ? currentStreak.lastSnapFromB : now,
        },
      });
    }

    return [createdSnap, currentStreak];
  });

  return { snap, streakCount: streak.streakCount };
}

export async function getSnapInbox(userId) {
  const now = new Date();

  const received = await prisma.snap.findMany({
    where: {
      receiverId: userId,
      isOpened: false,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      senderId: true,
      iv: true,
      encryptedMeta: true,
      viewTimerSec: true,
      expiresAt: true,
      createdAt: true,
      sender: {
        select: {
          id: true,
          username: true,
          displayName: true,
          isOnline: true,
        },
      },
    },
  });

  const sent = await prisma.snap.findMany({
    where: {
      senderId: userId,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
    select: {
      id: true,
      receiverId: true,
      viewTimerSec: true,
      isOpened: true,
      openedAt: true,
      expiresAt: true,
      createdAt: true,
      receiver: {
        select: {
          id: true,
          username: true,
          displayName: true,
        },
      },
    },
  });

  return { received, sent };
}

export async function openSnap(snapId, userId) {
  const now = new Date();
  const snap = await prisma.snap.findUnique({
    where: { id: snapId },
  });

  if (!snap || snap.expiresAt.getTime() < now.getTime()) {
    throw notFound('Snap not found or expired');
  }
  if (snap.receiverId !== userId) {
    throw forbidden('Only the recipient can open this snap');
  }

  // Atomic conditional update prevents double-open race conditions
  const updated = await prisma.snap.updateMany({
    where: {
      id: snapId,
      receiverId: userId,
      isOpened: false,
      expiresAt: { gt: now },
    },
    data: { isOpened: true, openedAt: now },
  });

  if (updated.count === 0) {
    throw badRequest('Snap has already been opened');
  }

  const download = await storage.getDownloadUrl(snap.objectKey);

  return {
    snap: {
      id: snap.id,
      senderId: snap.senderId,
      iv: snap.iv,
      encryptedMeta: snap.encryptedMeta,
      viewTimerSec: snap.viewTimerSec,
      openedAt: now,
      download,
    },
  };
}

export async function wipeSnap(snapId, userId) {
  const snap = await prisma.snap.findUnique({
    where: { id: snapId },
    select: { id: true, senderId: true, receiverId: true, objectKey: true },
  });
  if (!snap) throw notFound('Snap not found');
  if (snap.senderId !== userId && snap.receiverId !== userId) {
    throw forbidden('Not authorized to wipe this snap');
  }

  await prisma.snap.delete({ where: { id: snapId } });

  try {
    await storage.deleteObject(snap.objectKey);
  } catch (err) {
    logger.warn({ err: err.message, objectKey: snap.objectKey }, 'Failed to wipe snap blob');
  }

  return { wiped: true, snapId };
}

export async function getUserStreaks(userId) {
  const now = Date.now();

  const rows = await prisma.streak.findMany({
    where: {
      OR: [{ userAId: userId }, { userBId: userId }],
      streakCount: { gt: 0 },
    },
    include: {
      userA: { select: { id: true, username: true, displayName: true, isOnline: true } },
      userB: { select: { id: true, username: true, displayName: true, isOnline: true } },
    },
    orderBy: { streakCount: 'desc' },
  });

  return rows.map((row) => {
    const isA = row.userAId === userId;
    const friend = isA ? row.userB : row.userA;
    const latestActivity = Math.max(
      row.lastSnapFromA?.getTime() ?? 0,
      row.lastSnapFromB?.getTime() ?? 0
    );
    const expiresAtMs = latestActivity + STREAK_WINDOW_MS;
    const remainingMs = Math.max(0, expiresAtMs - now);

    return {
      id: row.id,
      friend,
      streakCount: row.streakCount,
      lastSnapFromMe: isA ? row.lastSnapFromA : row.lastSnapFromB,
      lastSnapFromFriend: isA ? row.lastSnapFromB : row.lastSnapFromA,
      expiresAt: new Date(expiresAtMs).toISOString(),
      isAtRisk: remainingMs > 0 && remainingMs <= STREAK_AT_RISK_MS,
      isExpired: remainingMs === 0,
    };
  });
}
