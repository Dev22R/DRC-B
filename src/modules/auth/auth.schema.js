import { z } from 'zod';

export const requestOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
});

export const verifyOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code'),
});

export const updateProfileSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Username must be at least 3 characters')
    .max(24, 'Username must be at most 24 characters')
    .regex(/^[a-z0-9_]+$/, 'Username can only contain lowercase letters, numbers, and underscores'),
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name is required')
    .max(50, 'Display name must be at most 50 characters'),
});

export const saveKeyBackupSchema = z.object({
  encryptedKeyBackup: z
    .string()
    .min(20, 'Encrypted key backup payload is required')
    .max(65536, 'Encrypted key backup is too large'),
});
