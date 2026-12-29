import { prisma } from '../../config/db.js';
import { storage } from '../../config/storage.js';
import { logger } from '../../config/logger.js';
import { forbidden, notFound } from '../../utils/errors.js';

const STORY_TTL_MS = 24 * 60 * 60 * 1000;

export async function createStory(authorId, payload) {
  const expiresAt = new Date(Date.now() + STORY_TTL_MS);

  const story = await prisma.story.create({
    data: {
      authorId,
      objectKey: payload.objectKey,
      mediaType: payload.mediaType,
      iv: payload.iv,
      encryptedCaption: payload.encryptedCaption ?? null,
      visibility: payload.visibility,
      expiresAt,
      keys: {
        create: payload.wrappedKeys.map((wk) => ({
          viewerId: wk.viewerId,
          wrappedStoryKey: wk.wrappedStoryKey,
        })),
      },
    },
    select: {
      id: true,
      authorId: true,
      objectKey: true,
      mediaType: true,
      iv: true,
      encryptedCaption: true,
      visibility: true,
      expiresAt: true,
      createdAt: true,
    },
  });

  const viewerIds = payload.wrappedKeys
    .map((wk) => wk.viewerId)
    .filter((uid) => uid !== authorId);

  return { story, viewerIds };
}

export async function getStoriesFeed(userId) {
  const now = new Date();

  const stories = await prisma.story.findMany({
    where: {
      expiresAt: { gt: now },
      OR: [
        { authorId: userId },
        { keys: { some: { viewerId: userId } } },
      ],
    },
    orderBy: { createdAt: 'asc' },
    include: {
      author: {
        select: {
          id: true,
          username: true,
          displayName: true,
          isOnline: true,
        },
      },
      keys: {
        where: { viewerId: userId },
        take: 1,
        select: { wrappedStoryKey: true },
      },
      views: {
        where: { viewerId: userId },
        take: 1,
        select: { viewedAt: true },
      },
      _count: {
        select: { views: true },
      },
    },
  });

  // Group stories by author for Instagram/WhatsApp-style story rings
  const grouped = new Map();
  for (const s of stories) {
    if (!grouped.has(s.authorId)) {
      grouped.set(s.authorId, {
        author: s.author,
        isOwn: s.authorId === userId,
        hasUnviewed: false,
        stories: [],
      });
    }
    const group = grouped.get(s.authorId);
    const hasViewed = s.views.length > 0;
    if (!hasViewed && s.authorId !== userId) {
      group.hasUnviewed = true;
    }

    group.stories.push({
      id: s.id,
      objectKey: s.objectKey,
      mediaType: s.mediaType,
      iv: s.iv,
      encryptedCaption: s.encryptedCaption,
      visibility: s.visibility,
      expiresAt: s.expiresAt,
      createdAt: s.createdAt,
      wrappedStoryKey: s.keys[0]?.wrappedStoryKey ?? null,
      hasViewed,
      viewedAt: s.views[0]?.viewedAt ?? null,
      ...(s.authorId === userId ? { viewCount: s._count.views } : {}),
    });
  }

  // Own stories first, then unviewed, then viewed
  return Array.from(grouped.values()).sort((a, b) => {
    if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1;
    if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
    return 0;
  });
}

export async function markStoryViewed(storyId, viewerId) {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: {
      id: true,
      authorId: true,
      expiresAt: true,
      keys: { where: { viewerId }, select: { id: true } },
    },
  });

  if (!story || story.expiresAt.getTime() < Date.now()) {
    throw notFound('Story not found or expired');
  }
  if (story.authorId !== viewerId && story.keys.length === 0) {
    throw forbidden('You are not authorized to view this story');
  }

  const view = await prisma.storyView.upsert({
    where: { storyId_viewerId: { storyId, viewerId } },
    update: { viewedAt: new Date() },
    create: { storyId, viewerId },
  });

  return view;
}

export async function getStoryViews(storyId, authorId) {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: { id: true, authorId: true },
  });
  if (!story) throw notFound('Story not found');
  if (story.authorId !== authorId) {
    throw forbidden('Only the story author can inspect viewers');
  }

  return prisma.storyView.findMany({
    where: { storyId },
    orderBy: { viewedAt: 'desc' },
    select: {
      viewedAt: true,
      viewer: {
        select: {
          id: true,
          username: true,
          displayName: true,
        },
      },
    },
  });
}

export async function deleteStory(storyId, authorId) {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: { id: true, authorId: true, objectKey: true },
  });
  if (!story) throw notFound('Story not found');
  if (story.authorId !== authorId) {
    throw forbidden('Only the story author can delete this story');
  }

  await prisma.story.delete({ where: { id: storyId } });

  try {
    await storage.deleteObject(story.objectKey);
  } catch (err) {
    logger.warn({ err: err.message, objectKey: story.objectKey }, 'Failed to delete story blob');
  }

  return { deleted: true, storyId };
}
