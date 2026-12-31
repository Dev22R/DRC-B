import { Router } from 'express';
import { prisma } from '../../config/db.js';
import { getIO } from '../../sockets/index.js';
import { validate } from '../../middlewares/validate.js';
import { requireAuth } from '../../middlewares/auth.js';
import { otpRequestLimiter, otpVerifyLimiter } from '../../middlewares/rateLimit.js';
import { notFound } from '../../utils/errors.js';
import {
  registerSchema,
  loginSchema,
  requestEmailOtpSchema,
  verifyEmailOtpSchema,
  forgotRequestOtpSchema,
  forgotResetPasswordSchema,
  updateProfileSchema,
  updateAvatarSchema,
  saveKeyBackupSchema,
} from './auth.schema.js';
import * as authController from './auth.controller.js';

const router = Router();

// Mobile Number + Password Auth
router.post('/register', otpVerifyLimiter, validate({ body: registerSchema }), authController.register);
router.post('/login', otpVerifyLimiter, validate({ body: loginSchema }), authController.login);

// Session
router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);

// Forgot Password via Verified Email OTP
router.post(
  '/forgot-password/request-otp',
  otpRequestLimiter,
  validate({ body: forgotRequestOtpSchema }),
  authController.forgotRequestOtp
);
router.post(
  '/forgot-password/reset',
  otpVerifyLimiter,
  validate({ body: forgotResetPasswordSchema }),
  authController.forgotResetPassword
);

// Authenticated Profile & Email Verification
router.get('/me', requireAuth, authController.me);
router.put(
  '/profile',
  requireAuth,
  validate({ body: updateProfileSchema }),
  authController.updateProfile
);
router.put(
  '/avatar',
  requireAuth,
  validate({ body: updateAvatarSchema }),
  authController.updateAvatar
);
router.delete('/avatar', requireAuth, authController.deleteAvatar);
router.post(
  '/email/request-otp',
  requireAuth,
  otpRequestLimiter,
  validate({ body: requestEmailOtpSchema }),
  authController.requestEmailOtp
);
router.post(
  '/email/verify-otp',
  requireAuth,
  otpVerifyLimiter,
  validate({ body: verifyEmailOtpSchema }),
  authController.verifyEmailOtp
);

// Zero-knowledge Key Backup
router.get('/key-backup', requireAuth, authController.getKeyBackup);
router.put(
  '/key-backup',
  requireAuth,
  validate({ body: saveKeyBackupSchema }),
  authController.saveKeyBackup
);

// Shared Mood Pill
router.put('/mood', requireAuth, async (req, res) => {
  const moodEmoji = typeof req.body?.moodEmoji === 'string' ? req.body.moodEmoji.trim().slice(0, 16) : null;
  const moodText = typeof req.body?.moodText === 'string' ? req.body.moodText.trim().slice(0, 60) : null;

  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: {
      moodEmoji: moodEmoji || null,
      moodText: moodText || null,
      moodUpdatedAt: moodEmoji || moodText ? new Date() : null,
    },
    select: {
      id: true,
      moodEmoji: true,
      moodText: true,
      moodUpdatedAt: true,
    },
  });

  // Broadcast live mood update to conversation peers
  const io = getIO();
  if (io) {
    const memberships = await prisma.conversationMember.findMany({
      where: { userId: req.user.id },
      select: {
        conversation: {
          select: {
            members: {
              where: { userId: { not: req.user.id } },
              select: { userId: true },
            },
          },
        },
      },
    });
    const peerIds = new Set();
    for (const m of memberships) {
      for (const p of m.conversation.members) peerIds.add(p.userId);
    }
    for (const pid of peerIds) {
      io.to(`user:${pid}`).emit('mood:update', user);
    }
  }

  res.json({ success: true, data: { mood: user } });
});

// Notification privacy preference
router.put('/preferences', requireAuth, async (req, res) => {
  const notifShowSender = Boolean(req.body?.notifShowSender);
  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: { notifShowSender },
    select: { id: true, notifShowSender: true },
  });
  res.json({ success: true, data: { preferences: user } });
});

// Active Sessions / Devices list & remote logout
router.get('/sessions', requireAuth, async (req, res) => {
  const sessions = await prisma.refreshToken.findMany({
    where: {
      userId: req.user.id,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      userAgent: true,
      ipAddress: true,
      createdAt: true,
      expiresAt: true,
    },
  });
  res.json({ success: true, data: { sessions } });
});

router.delete('/sessions/:sessionId', requireAuth, async (req, res) => {
  const existing = await prisma.refreshToken.findFirst({
    where: { id: req.params.sessionId, userId: req.user.id },
    select: { id: true },
  });
  if (!existing) throw notFound('Session not found');
  await prisma.refreshToken.update({
    where: { id: existing.id },
    data: { revokedAt: new Date() },
  });
  res.json({ success: true, data: { revoked: true, sessionId: existing.id } });
});

export default router;
