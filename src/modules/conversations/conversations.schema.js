import { z } from 'zod';

export const createDirectSchema = z.object({
  targetUserId: z.string().uuid('Invalid targetUserId UUID'),
});

export const conversationIdParamSchema = z.object({
  id: z.string().uuid('Invalid conversation id UUID'),
});

export const messagesQuerySchema = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(40),
});

export const sendMessageSchema = z.object({
  messageType: z
    .enum(['TEXT', 'IMAGE', 'VIDEO', 'VOICE', 'FILE', 'STORY_REPLY', 'SYSTEM'])
    .default('TEXT'),
  ciphertext: z.string().min(1, 'Ciphertext is required').max(131072),
  iv: z.string().min(8, 'IV is required').max(128),
  senderEphKey: z.string().max(2048).optional(),
  replyToId: z.string().uuid().optional().nullable(),
  expiresAt: z.string().datetime().optional(),
});

export const editMessageSchema = z.object({
  ciphertext: z.string().min(1).max(131072),
  iv: z.string().min(8).max(128),
  senderEphKey: z.string().max(2048).optional(),
});

export const pinMessageSchema = z.object({
  messageId: z.string().uuid().nullable(),
});

export const updateSettingsSchema = z.object({
  disappearAfterSec: z.number().int().min(0).max(604800).optional(),
  specialDateTitle: z.string().trim().max(80).nullable().optional(),
  specialDateAt: z.string().datetime().nullable().optional(),
  quickEmoji: z.string().trim().min(1).max(16).optional(),
  nickname: z.string().trim().max(40).nullable().optional(),
  isArchived: z.boolean().optional(),
});

export const loveNoteSchema = z.object({
  prompt: z.string().trim().min(3).max(200),
  answer: z.string().trim().min(1).max(1000),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const updateThemeSchema = z.object({
  themeKey: z.enum(['blush', 'lavender', 'peach', 'mint', 'starry']),
});

export const reactMessageSchema = z.object({
  emoji: z.string().trim().max(32), // empty string clears reaction; allows any Unicode emoji
});
