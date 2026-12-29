import { z } from 'zod';

export const createStorySchema = z.object({
  objectKey: z
    .string()
    .trim()
    .regex(/^story\/[a-zA-Z0-9_-]+\.enc$/, 'Story objectKey must start with story/ and end with .enc'),
  mediaType: z.enum(['IMAGE', 'VIDEO']),
  iv: z.string().min(8).max(128),
  encryptedCaption: z.string().max(4096).optional(),
  visibility: z.enum(['ALL', 'CLOSE_FRIENDS', 'CUSTOM']).default('ALL'),
  wrappedKeys: z
    .array(
      z.object({
        viewerId: z.string().uuid(),
        wrappedStoryKey: z.string().min(16).max(4096),
      })
    )
    .min(1, 'At least one viewer wrapped key (including self) is required')
    .max(500),
});

export const storyIdParamSchema = z.object({
  id: z.string().uuid('Invalid story id UUID'),
});
