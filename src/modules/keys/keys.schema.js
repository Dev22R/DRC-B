import { z } from 'zod';

export const registerDeviceSchema = z.object({
  deviceName: z.string().trim().min(1).max(60).default('Web Browser'),
  identityPublicKey: z.string().min(20).max(2048),
  signedPreKey: z.string().min(20).max(2048),
  signedPreKeySig: z.string().max(2048).optional(),
});

export const uploadPreKeysSchema = z.object({
  preKeys: z
    .array(
      z.object({
        keyId: z.number().int().positive(),
        publicKey: z.string().min(20).max(2048),
      })
    )
    .min(1)
    .max(100),
});

export const userIdParamSchema = z.object({
  userId: z.string().uuid('Invalid userId UUID'),
});
