import { prisma } from '../../config/db.js';
import { env } from '../../config/env.js';
import { storage } from '../../config/storage.js';
import { logger } from '../../config/logger.js';
import {
  generateOtp,
  hashOtp,
  hashToken,
  safeEqualHex,
  hashPassword,
  verifyPassword,
  normalizePhone,
} from '../../utils/crypto.js';
import { badRequest, tooManyRequests, unauthorized, notFound, AppError } from '../../utils/errors.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../utils/jwt.js';
import { sendOtpEmail } from '../../utils/mailer.js';

const OTP_COOLDOWN_MS = 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function ensureDb() {
  if (!prisma) {
    throw new AppError(
      'Database is not initialized yet. Set DATABASE_URL and run `npm run db:generate`.',
      503,
      'DB_NOT_READY'
    );
  }
}

async function issueSessionTokens(user, meta = {}) {
  const accessToken = signAccessToken({
    sub: user.id,
    email: user.email ?? null,
    phone: user.phone ?? null,
    username: user.username ?? null,
  });

  const refreshToken = signRefreshToken({ sub: user.id });
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      userAgent: meta.userAgent ?? null,
      ipAddress: meta.ipAddress ?? null,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });

  return { accessToken, refreshToken };
}

async function sendEmailCodeInternal(email) {
  const latest = await prisma.emailOtp.findFirst({
    where: { email },
    orderBy: { createdAt: 'desc' },
  });

  if (latest && Date.now() - latest.createdAt.getTime() < OTP_COOLDOWN_MS) {
    const waitSec = Math.ceil(
      (OTP_COOLDOWN_MS - (Date.now() - latest.createdAt.getTime())) / 1000
    );
    throw tooManyRequests(`Please wait ${waitSec}s before requesting a new code.`);
  }

  const otp = generateOtp();
  const otpHash = hashOtp(email, otp);
  const expiresAt = new Date(Date.now() + env.OTP_EXPIRES_MINUTES * 60 * 1000);

  await prisma.$transaction([
    prisma.emailOtp.updateMany({
      where: { email, consumedAt: null },
      data: { consumedAt: new Date() },
    }),
    prisma.emailOtp.create({
      data: { email, otpHash, expiresAt },
    }),
  ]);

  await sendOtpEmail(email, otp);

  return {
    message: 'Verification code sent to your email',
    expiresInSeconds: env.OTP_EXPIRES_MINUTES * 60,
  };
}

async function consumeEmailCodeInternal(email, otp) {
  const record = await prisma.emailOtp.findFirst({
    where: { email, consumedAt: null },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) {
    throw badRequest('No active code found for this email. Please request a new one.');
  }

  if (record.expiresAt.getTime() < Date.now()) {
    throw badRequest('Code has expired. Please request a new one.');
  }

  if (record.attempts >= record.maxAttempts) {
    throw tooManyRequests('Too many wrong attempts. Please request a new code.');
  }

  const expectedHash = hashOtp(email, otp);
  if (!safeEqualHex(record.otpHash, expectedHash)) {
    await prisma.emailOtp.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    const remaining = record.maxAttempts - (record.attempts + 1);
    throw badRequest(`Wrong code. ${remaining} attempt(s) left.`);
  }

  await prisma.emailOtp.update({
    where: { id: record.id },
    data: { consumedAt: new Date() },
  });
}

// ── 1. MOBILE NUMBER + PASSWORD REGISTER / LOGIN ────────────────────────

export async function registerWithPhone(rawPhone, password, meta = {}) {
  ensureDb();
  const phone = normalizePhone(rawPhone);
  if (phone.length < 10) throw badRequest('Enter a valid mobile number');

  const existing = await prisma.user.findUnique({ where: { phone } });
  if (existing) {
    throw new AppError('This mobile number is already registered. Please log in.', 409, 'PHONE_TAKEN');
  }

  const user = await prisma.user.create({
    data: {
      phone,
      passwordHash: hashPassword(password),
    },
  });

  const { accessToken, refreshToken } = await issueSessionTokens(user, meta);
  return {
    accessToken,
    refreshToken,
    isNewUser: true,
    user: sanitizeUser(user),
  };
}

export async function loginWithPhone(rawPhone, password, meta = {}) {
  ensureDb();
  const phone = normalizePhone(rawPhone);

  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user || !user.passwordHash) {
    throw unauthorized('Invalid mobile number or password');
  }

  if (!verifyPassword(password, user.passwordHash)) {
    throw unauthorized('Invalid mobile number or password');
  }

  const { accessToken, refreshToken } = await issueSessionTokens(user, meta);
  return {
    accessToken,
    refreshToken,
    isNewUser: false,
    user: sanitizeUser(user),
  };
}

// ── 2. PROFILE EMAIL VERIFICATION (OTP) ─────────────────────────────────

export async function requestEmailVerificationOtp(userId, email) {
  ensureDb();
  const taken = await prisma.user.findFirst({
    where: { email, isEmailVerified: true, id: { not: userId } },
    select: { id: true },
  });
  if (taken) {
    throw new AppError('This email is already verified by another account', 409, 'EMAIL_TAKEN');
  }

  return sendEmailCodeInternal(email);
}

export async function verifyEmailVerificationOtp(userId, email, otp) {
  ensureDb();
  const taken = await prisma.user.findFirst({
    where: { email, isEmailVerified: true, id: { not: userId } },
    select: { id: true },
  });
  if (taken) {
    throw new AppError('This email is already verified by another account', 409, 'EMAIL_TAKEN');
  }

  await consumeEmailCodeInternal(email, otp);

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      email,
      isEmailVerified: true,
    },
  });

  return sanitizeUser(user);
}

// ── 3. FORGOT PASSWORD (VERIFIED EMAIL OTP) ─────────────────────────────

export async function requestForgotPasswordOtp(email) {
  ensureDb();
  const user = await prisma.user.findFirst({
    where: { email, isEmailVerified: true },
    select: { id: true },
  });

  if (!user) {
    throw notFound('No verified account found with this email');
  }

  return sendEmailCodeInternal(email);
}

export async function resetPasswordWithEmailOtp(email, otp, newPassword) {
  ensureDb();
  const user = await prisma.user.findFirst({
    where: { email, isEmailVerified: true },
    select: { id: true },
  });

  if (!user) {
    throw notFound('No verified account found with this email');
  }

  await consumeEmailCodeInternal(email, otp);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: hashPassword(newPassword) },
    }),
    // Security: revoke all existing sessions after password reset
    prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  return { message: 'Password updated successfully. Please log in with your new password.' };
}

// ── 4. SESSION, PROFILE & KEY BACKUP ────────────────────────────────────

export async function refreshSession(rawRefreshToken, meta = {}) {
  ensureDb();
  if (!rawRefreshToken) {
    throw unauthorized('Missing refresh token');
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(rawRefreshToken);
  } catch {
    throw unauthorized('Invalid or expired refresh token');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!stored || stored.revokedAt || stored.expiresAt.getTime() < Date.now()) {
    throw unauthorized('Refresh token revoked or expired');
  }

  if (stored.userId !== decoded.sub) {
    throw unauthorized('Token subject mismatch');
  }

  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { revokedAt: new Date() },
  });

  const { accessToken, refreshToken } = await issueSessionTokens(stored.user, meta);

  return {
    accessToken,
    refreshToken,
    user: sanitizeUser(stored.user),
  };
}

export async function logoutSession(rawRefreshToken) {
  if (!prisma || !rawRefreshToken) return;
  const tokenHash = hashToken(rawRefreshToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getMe(userId) {
  ensureDb();
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw unauthorized('User no longer exists');
  return sanitizeUser(user);
}

export async function updateProfile(userId, { username, displayName }) {
  ensureDb();
  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing && existing.id !== userId) {
    throw new AppError('Username is already taken', 409, 'USERNAME_TAKEN');
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      username,
      displayName,
      isProfileComplete: true,
    },
  });

  return sanitizeUser(user);
}

export async function updateAvatar(userId, { avatarObjectKey, avatarIv }) {
  ensureDb();
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatarObjectKey: true },
  });

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      avatarObjectKey,
      avatarIv: avatarIv ?? 'plain',
    },
  });

  // Clean up previous avatar blob from storage so no orphan files remain
  if (existing?.avatarObjectKey && existing.avatarObjectKey !== avatarObjectKey) {
    storage.deleteObject(existing.avatarObjectKey).catch((err) => {
      logger.warn({ err: err.message, key: existing.avatarObjectKey }, 'Old avatar delete failed');
    });
  }

  return sanitizeUser(user);
}

export async function deleteAvatar(userId) {
  ensureDb();
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatarObjectKey: true },
  });

  const user = await prisma.user.update({
    where: { id: userId },
    data: { avatarObjectKey: null, avatarIv: null },
  });

  if (existing?.avatarObjectKey) {
    storage.deleteObject(existing.avatarObjectKey).catch((err) => {
      logger.warn({ err: err.message, key: existing.avatarObjectKey }, 'Avatar delete failed');
    });
  }

  return sanitizeUser(user);
}

export async function saveKeyBackup(userId, encryptedKeyBackup) {
  ensureDb();
  await prisma.user.update({
    where: { id: userId },
    data: { encryptedKeyBackup },
  });
  return { message: 'Encrypted key backup saved' };
}

export async function getKeyBackup(userId) {
  ensureDb();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { encryptedKeyBackup: true },
  });
  if (!user) throw unauthorized('User no longer exists');
  return { encryptedKeyBackup: user.encryptedKeyBackup ?? null };
}

function sanitizeUser(user) {
  return {
    id: user.id,
    phone: user.phone ?? null,
    email: user.email ?? null,
    isEmailVerified: Boolean(user.isEmailVerified),
    username: user.username,
    displayName: user.displayName,
    avatarObjectKey: user.avatarObjectKey ?? null,
    avatarIv: user.avatarIv ?? null,
    isProfileComplete: user.isProfileComplete,
    hasKeyBackup: Boolean(user.encryptedKeyBackup),
    isOnline: user.isOnline,
    lastSeenAt: user.lastSeenAt,
    createdAt: user.createdAt,
  };
}
