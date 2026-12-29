import { z } from 'zod';

export const presignUploadSchema = z.object({
  kind: z.enum(['media', 'story', 'snap', 'avatar']).default('media'),
  sizeBytes: z.number().int().positive().max(100 * 1024 * 1024).optional(), // max 100MB
});

export const presignDownloadSchema = z.object({
  objectKey: z
    .string()
    .trim()
    .regex(/^(media|story|snap|avatar)\/[a-zA-Z0-9_-]+\.enc$/, 'Invalid encrypted objectKey'),
});
