import crypto from 'node:crypto';
import { env } from '../config/env.js';

/** Generate cryptographically secure 6-digit numeric OTP. */
export function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

/** HMAC-SHA256 hash for OTPs so plaintext OTP is never stored in DB. */
export function hashOtp(email, otp) {
  return crypto
    .createHmac('sha256', env.OTP_SECRET)
    .update(`${email.trim().toLowerCase()}:${otp}`)
    .digest('hex');
}

/** Constant-time equality check to prevent timing attacks. */
export function safeEqualHex(a, b) {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** SHA-256 hash for opaque tokens (refresh tokens). */
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Generate opaque UUID-based encrypted blob key (hides filename/mime). */
export function generateObjectKey(prefix = 'media') {
  return `${prefix}/${crypto.randomUUID()}.enc`;
}
