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
