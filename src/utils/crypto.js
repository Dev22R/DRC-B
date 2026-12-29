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

/** Hash password using Node built-in scrypt with 16-byte random salt. */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/** Constant-time password verification against stored `salt:hash`. */
export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

/** Normalize mobile number (keep digits only; strip spaces, dashes, country formatting). */
export function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length > 10 && digits.startsWith('91') && digits.length === 12
    ? digits.slice(2)
    : digits;
}
