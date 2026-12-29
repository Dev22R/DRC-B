import { z } from 'zod';

export const searchUsersQuerySchema = z.object({
  q: z.string().trim().min(1, 'Search query is required').max(50),
  limit: z.coerce.number().int().min(1).max(30).default(15),
});

export const usernameParamSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(24),
});

export const userIdParamSchema = z.object({
  userId: z.string().uuid('Invalid userId UUID'),
});

export const sharedMediaQuerySchema = z.object({
  type: z.enum(['ALL', 'IMAGE', 'VIDEO', 'VOICE', 'FILE']).default('ALL'),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(60).default(20),
});
