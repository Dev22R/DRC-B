import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { requireAuth } from '../../middlewares/auth.js';
import { otpRequestLimiter, otpVerifyLimiter } from '../../middlewares/rateLimit.js';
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

export default router;
