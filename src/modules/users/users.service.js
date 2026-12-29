import { prisma } from '../../config/db.js';
import { notFound } from '../../utils/errors.js';

export async function searchUsers(currentUserId, query, limit = 15) {
  const users = await prisma.user.findMany({
    where: {
      id: { not: currentUserId },
      OR: [
        { username: { contains: query.toLowerCase(), mode: 'insensitive' } },
        { displayName: { contains: query, mode: 'insensitive' } },
      ],
    },
    take: limit,
    select: {
      id: true,
      username: true,
      displayName: true,
      isOnline: true,
      lastSeenAt: true,
      devices: {
        where: { isActive: true },
        take: 1,
        select: { id: true },
      },
    },
    orderBy: [{ isOnline: 'desc' }, { username: 'asc' }],
  });

  return users.map((u) => ({
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    isOnline: u.isOnline,
    lastSeenAt: u.lastSeenAt,
    hasE2eeKeys: u.devices.length > 0,
  }));
}

export async function getUserByUsername(username) {
  const user = await prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      displayName: true,
      isOnline: true,
      lastSeenAt: true,
      createdAt: true,
      devices: {
        where: { isActive: true },
        take: 1,
        select: { id: true },
      },
    },
  });

  if (!user) throw notFound('User not found');

  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    isOnline: user.isOnline,
    lastSeenAt: user.lastSeenAt,
    hasE2eeKeys: user.devices.length > 0,
    createdAt: user.createdAt,
  };
}

export async function getUserSharedMedia(currentUserId, targetUserId, { type = 'ALL', cursor, limit = 20 }) {
  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true,
      username: true,
      displayName: true,
      avatarObjectKey: true,
      isOnline: true,
      lastSeenAt: true,
    },
  });

  if (!target) throw notFound('User not found');

  // Find direct conversation between currentUser and targetUser
  const conversation = await prisma.conversation.findFirst({
    where: {
      type: 'DIRECT',
      AND: [
        { members: { some: { userId: currentUserId } } },
        { members: { some: { userId: targetUserId } } },
      ],
    },
    select: { id: true },
  });

  if (!conversation) {
    return {
      user: target,
      conversationId: null,
      media: [],
      nextCursor: null,
      hasMore: false,
    };
  }

  const allowedTypes = type === 'ALL' ? ['IMAGE', 'VIDEO', 'VOICE', 'FILE'] : [type];

  const rows = await prisma.message.findMany({
    where: {
      conversationId: conversation.id,
      isDeleted: false,
      messageType: { in: allowedTypes },
    },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      senderId: true,
      messageType: true,
      ciphertext: true,
      iv: true,
      senderEphKey: true,
      createdAt: true,
    },
  });

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? items[items.length - 1].id : null;

  return {
    user: target,
    conversationId: conversation.id,
    media: items,
    nextCursor,
    hasMore,
  };
}
