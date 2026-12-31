import { Server } from 'socket.io';
import { prisma } from '../config/db.js';
import { env, allowedOrigins, isProd } from '../config/env.js';
import { logger } from '../config/logger.js';
import { sendNewMessagePush } from '../config/push.js';
import { verifyAccessToken } from '../utils/jwt.js';
import {
  assertConversationMember,
  createEncryptedMessage,
  updateMessageStatus,
} from '../modules/conversations/conversations.service.js';

// Track active socket IDs per user (supports multi-tab / multi-device)
const onlineUsers = new Map();
let ioInstance = null;

export function getIO() {
  return ioInstance;
}

const corsOrigins = new Set([
  ...allowedOrigins,
  `http://localhost:${env.PORT}`,
  `http://127.0.0.1:${env.PORT}`,
]);

function isSocketOriginAllowed(origin) {
  if (!origin || corsOrigins.has(origin)) return true;
  if (!isProd && /^http:\/\/(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)[\d.]+:\d+$/.test(origin)) {
    return true;
  }
  return false;
}

/** Notify only conversation peers instead of broadcasting globally to strangers. */
async function emitPresenceToPeers(io, userId, payload) {
  try {
    if (!prisma) return;
    const memberships = await prisma.conversationMember.findMany({
      where: { userId },
      select: {
        conversation: {
          select: {
            members: {
              where: { userId: { not: userId } },
              select: { userId: true },
            },
          },
        },
      },
    });

    const peerIds = new Set();
    for (const m of memberships) {
      for (const peer of m.conversation.members) {
        peerIds.add(peer.userId);
      }
    }

    for (const peerId of peerIds) {
      io.to(`user:${peerId}`).emit('presence:update', payload);
    }
  } catch (err) {
    logger.warn({ err: err.message, userId }, 'Failed to emit scoped presence');
  }
}

export function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        if (isSocketOriginAllowed(origin)) return callback(null, true);
        return callback(new Error(`Socket CORS blocked: ${origin}`));
      },
      credentials: true,
    },
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  ioInstance = io;

  // Authenticate every WebSocket connection with Access JWT
  io.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

    if (!token) {
      return next(new Error('Unauthorized: Missing socket token'));
    }

    try {
      const decoded = verifyAccessToken(token);
      socket.user = {
        id: decoded.sub,
        email: decoded.email,
        username: decoded.username ?? null,
      };
      return next();
    } catch {
      return next(new Error('Unauthorized: Invalid or expired socket token'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.user.id;
    socket.join(`user:${userId}`);

    const wasOffline = !onlineUsers.has(userId);
    if (wasOffline) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId).add(socket.id);

    logger.debug({ userId, socketId: socket.id }, 'Socket connected');

    if (wasOffline) {
      prisma?.user
        .update({ where: { id: userId }, data: { isOnline: true } })
        .catch(() => {});
      emitPresenceToPeers(io, userId, { userId, isOnline: true });
    }

    // Verified conversation room join (prevents eavesdropping on typing events)
    socket.on('conversation:join', async ({ conversationId }) => {
      if (!conversationId) return;
      try {
        await assertConversationMember(conversationId, userId);
        socket.join(`conv:${conversationId}`);
      } catch (err) {
        logger.warn({ err: err.message, userId, conversationId }, 'Blocked unauthorized room join');
      }
    });

    socket.on('conversation:leave', ({ conversationId }) => {
      if (conversationId) socket.leave(`conv:${conversationId}`);
    });

    // Blind typing indicators (only within verified joined rooms)
    socket.on('typing:start', ({ conversationId }) => {
      if (!conversationId || !socket.rooms.has(`conv:${conversationId}`)) return;
      socket.to(`conv:${conversationId}`).emit('typing:start', {
        conversationId,
        userId,
      });
    });

    socket.on('typing:stop', ({ conversationId }) => {
      if (!conversationId || !socket.rooms.has(`conv:${conversationId}`)) return;
      socket.to(`conv:${conversationId}`).emit('typing:stop', {
        conversationId,
        userId,
      });
    });

    // E2EE encrypted message relay (server CANNOT read ciphertext)
    socket.on('message:send', async (payload, ack) => {
      try {
        const { conversationId, messageType, ciphertext, iv, senderEphKey, replyToId, expiresAt } =
          payload || {};
        if (!conversationId || !ciphertext || !iv) {
          return ack?.({ ok: false, error: 'Missing required encrypted message fields' });
        }

        const { message, memberIds } = await createEncryptedMessage(conversationId, userId, {
          messageType,
          ciphertext,
          iv,
          senderEphKey,
          replyToId,
          expiresAt,
        });

        for (const uid of memberIds) {
          io.to(`user:${uid}`).emit('message:new', message);
        }

        // Background push for offline recipients (sender name + live unseen count only!)
        const offlineRecipients = memberIds.filter((uid) => uid !== userId && !onlineUsers.has(uid));
        if (offlineRecipients.length > 0) {
          sendNewMessagePush({
            conversationId,
            senderId: userId,
            recipientIds: offlineRecipients,
          });
        }

        return ack?.({ ok: true, message });
      } catch (err) {
        logger.warn({ err: err.message, userId }, 'socket message:send failed');
        return ack?.({ ok: false, error: err.message });
      }
    });

    // Delivery / Read receipt acknowledgements
    socket.on('message:ack', async ({ messageId, status }) => {
      try {
        if (!messageId || !['DELIVERED', 'READ'].includes(status)) return;
        const updated = await updateMessageStatus(messageId, userId, status);
        if (updated) {
          io.to(`user:${updated.senderId}`).emit('message:status', {
            messageId: updated.id,
            conversationId: updated.conversationId,
            status: updated.status,
          });
        }
      } catch (err) {
        logger.warn({ err: err.message, userId }, 'socket message:ack failed');
      }
    });

    // Watch / Listen Together synced playback events
    socket.on('media:sync', (payload) => {
      const { conversationId, url, action, timeSec } = payload || {};
      if (!conversationId || !socket.rooms.has(`conv:${conversationId}`)) return;
      socket.to(`conv:${conversationId}`).emit('media:sync', {
        conversationId,
        userId,
        url,
        action,
        timeSec: Number(timeSec) || 0,
        at: Date.now(),
      });
    });

    // 1-on-1 WebRTC Audio/Video Call signaling
    socket.on('call:offer', ({ toUserId, conversationId, callType, offer }) => {
      if (!toUserId || !offer) return;
      io.to(`user:${toUserId}`).emit('call:offer', {
        fromUserId: userId,
        fromName: socket.user.username || 'Friend',
        conversationId,
        callType: callType === 'video' ? 'video' : 'audio',
        offer,
      });
    });

    socket.on('call:answer', ({ toUserId, answer }) => {
      if (!toUserId || !answer) return;
      io.to(`user:${toUserId}`).emit('call:answer', { fromUserId: userId, answer });
    });

    socket.on('call:ice', ({ toUserId, candidate }) => {
      if (!toUserId || !candidate) return;
      io.to(`user:${toUserId}`).emit('call:ice', { fromUserId: userId, candidate });
    });

    socket.on('call:reject', ({ toUserId }) => {
      if (!toUserId) return;
      io.to(`user:${toUserId}`).emit('call:reject', { fromUserId: userId });
    });

    socket.on('call:end', ({ toUserId }) => {
      if (!toUserId) return;
      io.to(`user:${toUserId}`).emit('call:end', { fromUserId: userId });
    });

    socket.on('disconnect', () => {
      const sockets = onlineUsers.get(userId);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          onlineUsers.delete(userId);
          const now = new Date();
          prisma?.user
            .update({ where: { id: userId }, data: { isOnline: false, lastSeenAt: now } })
            .catch(() => {});
          emitPresenceToPeers(io, userId, {
            userId,
            isOnline: false,
            lastSeenAt: now.toISOString(),
          });
        }
      }
      logger.debug({ userId, socketId: socket.id }, 'Socket disconnected');
    });
  });

  return io;
}

export function isUserOnline(userId) {
  return onlineUsers.has(userId);
}
