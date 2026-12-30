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
  expiresAt: z.string().datetime().optional(),
});

export const updateThemeSchema = z.object({
  themeKey: z.enum(['blush', 'lavender', 'peach', 'mint', 'starry']),
});

export const reactMessageSchema = z.object({
  emoji: z.string().trim().max(32), // empty string clears reaction; allows any Unicode emoji
});
