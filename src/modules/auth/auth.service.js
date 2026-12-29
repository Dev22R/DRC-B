import { prisma } from '../../config/db.js';
import { env } from '../../config/env.js';
import { generateOtp, hashOtp, hashToken, safeEqualHex } from '../../utils/crypto.js';
import { badRequest, tooManyRequests, unauthorized, AppError } from '../../utils/errors.js';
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

export async function requestOtp(email) {
  ensureDb();

  // Enforce 60-second resend cooldown per email
  const latest = await prisma.emailOtp.findFirst({
    where: { email },
    orderBy: { createdAt: 'desc' },
  });

  if (latest && Date.now() - latest.createdAt.getTime() < OTP_COOLDOWN_MS) {
    const waitSec = Math.ceil(
      (OTP_COOLDOWN_MS - (Date.now() - latest.createdAt.getTime())) / 1000
    );
    throw tooManyRequests(`Please wait ${waitSec}s before requesting a new OTP.`);
  }

  const otp = generateOtp();
  const otpHash = hashOtp(email, otp);
  const expiresAt = new Date(Date.now() + env.OTP_EXPIRES_MINUTES * 60 * 1000);

  // Invalidate any previous unconsumed OTPs for this email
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
    message: 'OTP sent successfully',
    expiresInSeconds: env.OTP_EXPIRES_MINUTES * 60,
  };
}

export async function verifyOtp(email, otp, meta = {}) {
  ensureDb();

  const record = await prisma.emailOtp.findFirst({
    where: { email, consumedAt: null },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) {
    throw badRequest('No active OTP found for this email. Please request a new one.');
  }

  if (record.expiresAt.getTime() < Date.now()) {
    throw badRequest('OTP has expired. Please request a new one.');
  }

  if (record.attempts >= record.maxAttempts) {
    throw tooManyRequests('Maximum OTP attempts exceeded. Please request a new OTP.');
  }

  const expectedHash = hashOtp(email, otp);
  const isValid = safeEqualHex(record.otpHash, expectedHash);

  if (!isValid) {
    await prisma.emailOtp.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    const remaining = record.maxAttempts - (record.attempts + 1);
    throw badRequest(`Invalid OTP. ${remaining} attempt(s) remaining.`);
  }

  // Mark OTP consumed so it cannot be reused
  await prisma.emailOtp.update({
    where: { id: record.id },
    data: { consumedAt: new Date() },
  });

  // Find or create user
  let user = await prisma.user.findUnique({ where: { email } });
  let isNewUser = false;

  if (!user) {
    isNewUser = true;
    user = await prisma.user.create({
      data: { email },
    });
  }

  const accessToken = signAccessToken({
    sub: user.id,
    email: user.email,
    username: user.username,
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

  return {
    accessToken,
    refreshToken,
    isNewUser,
    user: sanitizeUser(user),
  };
}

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

  // Rotate refresh token
  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { revokedAt: new Date() },
  });

  const newRefreshToken = signRefreshToken({ sub: stored.user.id });
  await prisma.refreshToken.create({
    data: {
      userId: stored.user.id,
      tokenHash: hashToken(newRefreshToken),
      userAgent: meta.userAgent ?? null,
      ipAddress: meta.ipAddress ?? null,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });

  const accessToken = signAccessToken({
    sub: stored.user.id,
    email: stored.user.email,
    username: stored.user.username,
  });

  return {
    accessToken,
    refreshToken: newRefreshToken,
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
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    isProfileComplete: user.isProfileComplete,
    hasKeyBackup: Boolean(user.encryptedKeyBackup),
    isOnline: user.isOnline,
    lastSeenAt: user.lastSeenAt,
    createdAt: user.createdAt,
  };
}
