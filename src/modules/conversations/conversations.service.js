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
                  avatarObjectKey: true,
                  moodEmoji: true,
                  moodText: true,
                  moodUpdatedAt: true,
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
      disappearAfterSec: conv.disappearAfterSec || 0,
      specialDateTitle: conv.specialDateTitle || null,
      specialDateAt: conv.specialDateAt || null,
      quickEmoji: conv.quickEmoji || '❤️',
      pinnedMessageId: conv.pinnedMessageId || null,
      nickname: m.nickname || null,
      isArchived: Boolean(m.isArchived),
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
    where: {
      conversationId,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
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
      replyToId: true,
      isStarred: true,
      editedAt: true,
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
  const conv = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { disappearAfterSec: true },
  });
  const computedExpiresAt = payload.expiresAt
    ? new Date(payload.expiresAt)
    : conv?.disappearAfterSec > 0
    ? new Date(now.getTime() + conv.disappearAfterSec * 1000)
    : null;

  const [message] = await prisma.$transaction([
    prisma.message.create({
      data: {
        conversationId,
        senderId,
        messageType: payload.messageType ?? 'TEXT',
        ciphertext: payload.ciphertext,
        iv: payload.iv,
        senderEphKey: payload.senderEphKey ?? null,
        replyToId: payload.replyToId ?? null,
        expiresAt: computedExpiresAt,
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

export async function editMessage(conversationId, messageId, userId, payload) {
  await assertConversationMember(conversationId, userId);

  const msg = await prisma.message.findFirst({
    where: { id: messageId, conversationId, isDeleted: false },
    select: { id: true, senderId: true, createdAt: true },
  });
  if (!msg) throw notFound('Message not found');
  if (msg.senderId !== userId) throw forbidden('You can only edit your own messages');
  if (Date.now() - msg.createdAt.getTime() > 5 * 60 * 1000) {
    throw badRequest('Messages can only be edited within 5 minutes');
  }

  const updated = await prisma.message.update({
    where: { id: messageId },
    data: {
      ciphertext: payload.ciphertext,
      iv: payload.iv,
      senderEphKey: payload.senderEphKey ?? null,
      editedAt: new Date(),
    },
    select: {
      id: true,
      conversationId: true,
      ciphertext: true,
      iv: true,
      senderEphKey: true,
      editedAt: true,
    },
  });

  const members = await prisma.conversationMember.findMany({
    where: { conversationId },
    select: { userId: true },
  });

  return { message: updated, memberIds: members.map((m) => m.userId) };
}

export async function toggleStarMessage(conversationId, messageId, userId) {
  await assertConversationMember(conversationId, userId);

  const msg = await prisma.message.findFirst({
    where: { id: messageId, conversationId, isDeleted: false },
    select: { id: true, isStarred: true },
  });
  if (!msg) throw notFound('Message not found');

  const updated = await prisma.message.update({
    where: { id: messageId },
    data: { isStarred: !msg.isStarred },
    select: { id: true, conversationId: true, isStarred: true },
  });

  const members = await prisma.conversationMember.findMany({
    where: { conversationId },
    select: { userId: true },
  });

  return { ...updated, memberIds: members.map((m) => m.userId) };
}

export async function updatePinnedMessage(conversationId, userId, messageId) {
  await assertConversationMember(conversationId, userId);

  await prisma.conversation.update({
    where: { id: conversationId },
    data: { pinnedMessageId: messageId },
  });

  const members = await prisma.conversationMember.findMany({
    where: { conversationId },
    select: { userId: true },
  });

  return { conversationId, pinnedMessageId: messageId, memberIds: members.map((m) => m.userId) };
}

export async function updateConversationSettings(conversationId, userId, payload) {
  await assertConversationMember(conversationId, userId);

  const convData = {};
  if (payload.disappearAfterSec !== undefined) convData.disappearAfterSec = payload.disappearAfterSec;
  if (payload.specialDateTitle !== undefined) convData.specialDateTitle = payload.specialDateTitle;
  if (payload.specialDateAt !== undefined) {
    convData.specialDateAt = payload.specialDateAt ? new Date(payload.specialDateAt) : null;
  }
  if (payload.quickEmoji !== undefined) convData.quickEmoji = payload.quickEmoji;

  let conv = null;
  if (Object.keys(convData).length > 0) {
    conv = await prisma.conversation.update({
      where: { id: conversationId },
      data: convData,
      select: {
        id: true,
        disappearAfterSec: true,
        specialDateTitle: true,
        specialDateAt: true,
        quickEmoji: true,
      },
    });
  }

  const memData = {};
  if (payload.nickname !== undefined) memData.nickname = payload.nickname;
  if (payload.isArchived !== undefined) memData.isArchived = payload.isArchived;

  let member = null;
  if (Object.keys(memData).length > 0) {
    member = await prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: memData,
      select: { nickname: true, isArchived: true },
    });
  }

  const members = await prisma.conversationMember.findMany({
    where: { conversationId },
    select: { userId: true },
  });

  return {
    conversationId,
    shared: conv,
    member,
    memberIds: members.map((m) => m.userId),
  };
}

export async function getLoveNotes(conversationId, userId) {
  await assertConversationMember(conversationId, userId);
  return prisma.loveNote.findMany({
    where: { conversationId },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
}

export async function upsertLoveNote(conversationId, userId, payload) {
  await assertConversationMember(conversationId, userId);
  const dateKey = payload.dateKey || new Date().toISOString().slice(0, 10);

  const note = await prisma.loveNote.upsert({
    where: {
      conversationId_dateKey_authorId: {
        conversationId,
        dateKey,
        authorId: userId,
      },
    },
    update: { prompt: payload.prompt, answer: payload.answer },
    create: {
      conversationId,
      dateKey,
      prompt: payload.prompt,
      authorId: userId,
      answer: payload.answer,
    },
  });

  const members = await prisma.conversationMember.findMany({
    where: { conversationId },
    select: { userId: true },
  });

  return { note, memberIds: members.map((m) => m.userId) };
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
