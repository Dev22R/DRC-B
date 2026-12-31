import { prisma } from '../../config/db.js';
import { badRequest, forbidden, notFound } from '../../utils/errors.js';

export async function listConversations(userId) {
  const memberships = await prisma.conversationMember.findMany({
    where: { userId },
    include: {
      conversation: {
        include: {
          members: {
            include: {
              user: {
                select: {
                  id: true,
                  username: true,
                  displayName: true,
                  isOnline: true,
                  lastSeenAt: true,
                },
              },
            },
          },
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              id: true,
              senderId: true,
              messageType: true,
              ciphertext: true,
              iv: true,
              senderEphKey: true,
              status: true,
              isDeleted: true,
              createdAt: true,
            },
          },
        },
      },
    },
    orderBy: { conversation: { updatedAt: 'desc' } },
  });

  // Single batched unread count query instead of N+1 queries per chat
  const convIds = memberships.map((m) => m.conversation.id);
  const unreadRows = convIds.length
    ? await prisma.message.findMany({
        where: {
          conversationId: { in: convIds },
          senderId: { not: userId },
          isDeleted: false,
          status: { not: 'READ' },
        },
        select: { conversationId: true, createdAt: true },
      })
    : [];

  const lastReadMap = new Map(
    memberships.map((m) => [m.conversation.id, m.lastReadAt?.getTime() ?? 0])
  );
  const unreadMap = new Map();
  for (const row of unreadRows) {
    const lastReadMs = lastReadMap.get(row.conversationId) || 0;
    if (row.createdAt.getTime() > lastReadMs) {
      unreadMap.set(row.conversationId, (unreadMap.get(row.conversationId) || 0) + 1);
    }
  }

  return memberships.map((m) => {
    const conv = m.conversation;
    const peers = conv.members
      .filter((mem) => mem.userId !== userId)
      .map((mem) => mem.user);

    return {
      id: conv.id,
      type: conv.type,
      groupName: conv.groupName,
      themeKey: conv.themeKey || 'blush',
      updatedAt: conv.updatedAt,
      unreadCount: unreadMap.get(conv.id) || 0,
      peers,
      lastMessage: conv.messages[0] ?? null,
    };
  });
}

export async function getOrCreateDirectConversation(userId, targetUserId) {
  if (userId === targetUserId) {
    throw badRequest('Cannot create a direct conversation with yourself');
  }

  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) throw notFound('Target user not found');

  const existing = await prisma.conversation.findFirst({
    where: {
      type: 'DIRECT',
      AND: [
        { members: { some: { userId } } },
        { members: { some: { userId: targetUserId } } },
      ],
    },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              username: true,
              displayName: true,
              isOnline: true,
              lastSeenAt: true,
            },
          },
        },
      },
    },
  });

  if (existing) {
    return existing;
  }

  return prisma.conversation.create({
    data: {
      type: 'DIRECT',
      members: {
        create: [
          { userId, role: 'MEMBER' },
          { userId: targetUserId, role: 'MEMBER' },
        ],
      },
    },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              username: true,
              displayName: true,
              isOnline: true,
              lastSeenAt: true,
            },
          },
        },
      },
    },
  });
}

export async function assertConversationMember(conversationId, userId) {
  const membership = await prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
  });
  if (!membership) {
    throw forbidden('You are not a member of this conversation');
  }
  return membership;
}

export async function getConversationMessages(conversationId, userId, { cursor, limit = 40 }) {
  await assertConversationMember(conversationId, userId);

  const messages = await prisma.message.findMany({
    where: { conversationId },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      conversationId: true,
      senderId: true,
      messageType: true,
      ciphertext: true,
      iv: true,
      senderEphKey: true,
      status: true,
      isDeleted: true,
      expiresAt: true,
      createdAt: true,
      reactions: {
        select: {
          userId: true,
          emoji: true,
        },
      },
    },
  });

  const hasMore = messages.length > limit;
  const items = hasMore ? messages.slice(0, limit) : messages;
  const nextCursor = hasMore ? items[items.length - 1].id : null;

  return { messages: items, nextCursor, hasMore };
}

export async function createEncryptedMessage(conversationId, senderId, payload) {
  await assertConversationMember(conversationId, senderId);
  const now = new Date();

  const [message] = await prisma.$transaction([
    prisma.message.create({
      data: {
        conversationId,
        senderId,
        messageType: payload.messageType ?? 'TEXT',
        ciphertext: payload.ciphertext,
        iv: payload.iv,
        senderEphKey: payload.senderEphKey ?? null,
        expiresAt: payload.expiresAt ? new Date(payload.expiresAt) : null,
      },
    }),
    prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: now },
    }),
    prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId: senderId } },
      data: { lastReadAt: now },
    }),
    prisma.message.updateMany({
      where: {
        conversationId,
        senderId: { not: senderId },
        status: { not: 'READ' },
      },
      data: { status: 'READ' },
    }),
  ]);

  const members = await prisma.conversationMember.findMany({
    where: { conversationId },
    select: { userId: true },
  });

  return {
    message,
    memberIds: members.map((m) => m.userId),
  };
}

export async function markConversationRead(conversationId, userId) {
  await assertConversationMember(conversationId, userId);
  const now = new Date();

  const unreadMessages = await prisma.message.findMany({
    where: {
      conversationId,
      senderId: { not: userId },
      status: { not: 'READ' },
    },
    select: { id: true, senderId: true },
  });

  await prisma.$transaction([
    prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadAt: now },
    }),
    prisma.message.updateMany({
      where: {
        conversationId,
        senderId: { not: userId },
        status: { not: 'READ' },
      },
      data: { status: 'READ' },
    }),
  ]);

  return {
    conversationId,
    lastReadAt: now.toISOString(),
    updatedMessages: unreadMessages,
  };
}

export async function deleteMessage(conversationId, messageId, userId) {
  await assertConversationMember(conversationId, userId);

  const msg = await prisma.message.findFirst({
    where: { id: messageId, conversationId },
    select: { id: true, senderId: true },
  });
  if (!msg) throw notFound('Message not found');
  if (msg.senderId !== userId) {
    throw forbidden('You can only delete your own messages');
  }

  await prisma.message.update({
    where: { id: messageId },
    data: {
      isDeleted: true,
      ciphertext: '',
      iv: '',
      senderEphKey: null,
    },
  });

  const members = await prisma.conversationMember.findMany({
    where: { conversationId },
    select: { userId: true },
  });

  return {
    deleted: true,
    conversationId,
    messageId,
    memberIds: members.map((m) => m.userId),
  };
}

export async function updateConversationTheme(conversationId, userId, themeKey) {
  await assertConversationMember(conversationId, userId);

  const conv = await prisma.conversation.update({
    where: { id: conversationId },
    data: { themeKey },
    select: { id: true, themeKey: true },
  });

  const members = await prisma.conversationMember.findMany({
    where: { conversationId },
    select: { userId: true },
  });

  return {
    conversationId: conv.id,
    themeKey: conv.themeKey,
    memberIds: members.map((m) => m.userId),
  };
}

export async function toggleMessageReaction(conversationId, messageId, userId, rawEmoji) {
  await assertConversationMember(conversationId, userId);

  const msg = await prisma.message.findFirst({
    where: { id: messageId, conversationId, isDeleted: false },
    select: { id: true },
  });
  if (!msg) throw notFound('Message not found');

  const emoji = (rawEmoji || '').trim();
  const existing = await prisma.messageReaction.findUnique({
    where: { messageId_userId: { messageId, userId } },
  });

  if (!emoji || (existing && existing.emoji === emoji)) {
    if (existing) {
      await prisma.messageReaction.delete({ where: { id: existing.id } });
    }
  } else {
    await prisma.messageReaction.upsert({
      where: { messageId_userId: { messageId, userId } },
      update: { emoji },
      create: { messageId, userId, emoji },
    });
  }

  const [reactions, members] = await Promise.all([
    prisma.messageReaction.findMany({
      where: { messageId },
      select: { userId: true, emoji: true },
    }),
    prisma.conversationMember.findMany({
      where: { conversationId },
      select: { userId: true },
    }),
  ]);

  return {
    conversationId,
    messageId,
    reactions,
    memberIds: members.map((m) => m.userId),
  };
}

export async function updateMessageStatus(messageId, userId, status) {
  const msg = await prisma.message.findUnique({
    where: { id: messageId },
    select: { id: true, conversationId: true, senderId: true, status: true },
  });
  if (!msg) return null;

  await assertConversationMember(msg.conversationId, userId);
  if (msg.senderId === userId) return null;

  // Never downgrade READ -> DELIVERED
  if (msg.status === 'READ' && status === 'DELIVERED') return msg;

  return prisma.message.update({
    where: { id: messageId },
    data: { status },
    select: { id: true, conversationId: true, senderId: true, status: true },
  });
}
