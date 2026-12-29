import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().optional().default(''),

  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 chars'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 chars'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),

  OTP_SECRET: z.string().min(16, 'OTP_SECRET must be at least 16 chars'),
  OTP_EXPIRES_MINUTES: z.coerce.number().int().min(1).max(30).default(5),

  EMAIL_PROVIDER: z.enum(['console', 'resend', 'smtp', 'brevo']).default('console'),
  BREVO_API_KEY: z.string().optional().default(''),
  EMAIL_FROM: z.string().default('DRC Secure Chat <noreply@localhost>'),
  MAIL_FROM: z.string().optional().default(''),
  ADMIN_NOTIFY_EMAIL: z.string().optional().default(''),
  RESEND_API_KEY: z.string().optional().default(''),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .preprocess((val) => {
      if (typeof val === 'boolean') return val;
      if (typeof val === 'string') return val.trim().toLowerCase() === 'true';
      return false;
    }, z.boolean())
    .default(false),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),

  STORAGE_PROVIDER: z.enum(['local', 'supabase', 'r2']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('./encrypted_storage'),
  // Supabase S3-compatible storage (when STORAGE_PROVIDER=supabase)
  SUPABASE_S3_ENDPOINT: z.string().optional().default(''),
  SUPABASE_S3_REGION: z.string().optional().default('ap-southeast-1'),
  SUPABASE_S3_ACCESS_KEY_ID: z.string().optional().default(''),
  SUPABASE_S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
  SUPABASE_S3_BUCKET: z.string().default('love-space-encrypted'),
  // Cloudflare R2 (when STORAGE_PROVIDER=r2)
  R2_ACCOUNT_ID: z.string().optional().default(''),
  R2_ACCESS_KEY_ID: z.string().optional().default(''),
  R2_SECRET_ACCESS_KEY: z.string().optional().default(''),
  R2_BUCKET_NAME: z.string().default('drc-encrypted-media'),
  PRESIGN_EXPIRES_SECONDS: z.coerce.number().int().min(15).max(600).default(60),

  // Web Push (VAPID)
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().default('mailto:love-space@example.com'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
export const allowedOrigins = env.CLIENT_ORIGIN.split(',')
  .map((o) => o.trim())
  .filter(Boolean);
