import * as webpush from 'web-push';
import { prisma } from './db.js';
import { env } from './env.js';
import { logger } from './logger.js';

let configured = false;

export function isPushEnabled() {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}

function ensureConfigured() {
  if (configured) return true;
  if (!isPushEnabled()) return false;

  webpush.setVapidDetails(
    env.VAPID_SUBJECT,
    env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY
  );
  configured = true;
  return true;
}

/**
 * Send a Web Push payload to all devices subscribed by `userId`.
 * Automatically removes expired/invalid (404/410) subscriptions.
 */
export async function sendPushToUser(userId, payload) {
  if (!ensureConfigured() || !prisma) return;

  const subs = await prisma.pushSubscription.findMany({
    where: { userId },
  });
  if (subs.length === 0) return;

  const body = JSON.stringify(payload);

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          body
        );
      } catch (err) {
        const status = err?.statusCode;
        if (status === 404 || status === 410) {
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
        } else {
          logger.warn({ err: err?.message, userId, status }, 'Web Push send failed');
        }
      }
    })
  );
}

/**
 * Zero-knowledge new message notification:
 * Sends ONLY sender name + real-time unseen message count (NEVER message plaintext!).
 */
export async function sendNewMessagePush({ conversationId, senderId, recipientIds }) {
  if (!ensureConfigured() || !prisma) return;
  try {
    const sender = await prisma.user.findUnique({
      where: { id: senderId },
      select: { displayName: true, username: true },
    });
    const senderName = sender?.displayName || sender?.username || 'Someone';

    for (const recipientId of recipientIds) {
      if (recipientId === senderId) continue;

      // Real-time unseen message count for this recipient in this conversation
      const unseenCount = await prisma.message.count({
        where: {
          conversationId,
          senderId: { not: recipientId },
          isDeleted: false,
          status: { not: 'READ' },
        },
      });

      const totalUnseen = await prisma.message.count({
        where: {
          conversation: { members: { some: { userId: recipientId } } },
          senderId: { not: recipientId },
          isDeleted: false,
          status: { not: 'READ' },
        },
      });

      const countLabel =
        unseenCount === 1
          ? '1 new message · Tap to open'
          : `${unseenCount} unread messages · Tap to open`;

      await sendPushToUser(recipientId, {
        title: `💗 Message from ${senderName}`,
        body: countLabel,
        tag: `conv-${conversationId}`,
        url: `/chats/${conversationId}`,
        unseenCount,
        totalUnseen,
      });
    }
  } catch (err) {
    logger.warn({ err: err.message, conversationId }, 'Failed to dispatch new message push');
  }
}
