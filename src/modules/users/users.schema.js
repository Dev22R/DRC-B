import { z } from 'zod';

export const searchUsersQuerySchema = z.object({
  q: z.string().trim().min(1, 'Search query is required').max(50),
  limit: z.coerce.number().int().min(1).max(30).default(15),
});

export const usernameParamSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(24),
});
