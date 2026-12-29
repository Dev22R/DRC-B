import { z } from 'zod';

const phoneSchema = z
  .string()
  .trim()
  .min(10, 'Enter a valid mobile number')
  .max(16, 'Enter a valid mobile number')
  .refine((v) => v.replace(/\D/g, '').length >= 10, 'Mobile number must have at least 10 digits');

const passwordSchema = z
  .string()
  .min(6, 'Password must be at least 6 characters')
  .max(128, 'Password is too long');

const emailSchema = z.string().trim().toLowerCase().email('Please provide a valid email address');

const otpSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Code must be 6 digits');

export const registerSchema = z.object({
  phone: phoneSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(1, 'Password is required'),
});

export const requestEmailOtpSchema = z.object({
  email: emailSchema,
});

export const verifyEmailOtpSchema = z.object({
  email: emailSchema,
  otp: otpSchema,
});

export const forgotRequestOtpSchema = z.object({
  email: emailSchema,
});

export const forgotResetPasswordSchema = z.object({
  email: emailSchema,
  otp: otpSchema,
  newPassword: passwordSchema,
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

export const updateAvatarSchema = z.object({
  avatarObjectKey: z
    .string()
    .trim()
    .regex(/^avatar\/[a-zA-Z0-9_-]+\.enc$/, 'Avatar objectKey must start with avatar/ and end with .enc'),
  avatarIv: z.string().trim().min(1).max(256).default('plain'),
});
