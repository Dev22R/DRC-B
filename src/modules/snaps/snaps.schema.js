import { z } from 'zod';

export const createSnapSchema = z.object({
  receiverId: z.string().uuid('Invalid receiverId UUID'),
  objectKey: z
    .string()
    .trim()
    .regex(/^snap\/[a-zA-Z0-9_-]+\.enc$/, 'Snap objectKey must start with snap/ and end with .enc'),
  iv: z.string().min(8).max(128),
  encryptedMeta: z.string().min(1).max(8192),
  viewTimerSec: z.number().int().min(0).max(15).default(5), // 0 = view-once until closed
});

export const snapIdParamSchema = z.object({
  id: z.string().uuid('Invalid snap id UUID'),
});
