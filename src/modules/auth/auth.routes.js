import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { requireAuth } from '../../middlewares/auth.js';
import { otpRequestLimiter, otpVerifyLimiter } from '../../middlewares/rateLimit.js';
import {
  requestOtpSchema,
  verifyOtpSchema,
  updateProfileSchema,
  saveKeyBackupSchema,
} from './auth.schema.js';
import * as authController from './auth.controller.js';

const router = Router();

router.post(
  '/request-otp',
  otpRequestLimiter,
  validate({ body: requestOtpSchema }),
  authController.requestOtp
);

router.post(
  '/verify-otp',
  otpVerifyLimiter,
  validate({ body: verifyOtpSchema }),
  authController.verifyOtp
);

router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);

router.get('/me', requireAuth, authController.me);
router.put(
  '/profile',
  requireAuth,
  validate({ body: updateProfileSchema }),
  authController.updateProfile
);
router.get('/key-backup', requireAuth, authController.getKeyBackup);
router.put(
  '/key-backup',
  requireAuth,
  validate({ body: saveKeyBackupSchema }),
  authController.saveKeyBackup
);

export default router;
