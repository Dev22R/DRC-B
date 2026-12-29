import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db.js';
import { env } from '../../config/env.js';
import { isPushEnabled } from '../../config/push.js';
import { requireAuth } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';

const router = Router();

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(10),
    auth: z.string().min(6),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url(),
});

// Public VAPID key so frontend can subscribe smoothly
router.get('/vapid-key', (_req, res) => {
  res.json({
    success: true,
    data: {
      enabled: isPushEnabled(),
      publicKey: env.VAPID_PUBLIC_KEY || null,
    },
  });
});

router.post('/subscribe', requireAuth, validate({ body: subscribeSchema }), async (req, res) => {
  const { endpoint, keys } = req.body;

  await prisma.pushSubscription.upsert({
    where: { endpoint },
    update: {
      userId: req.user.id,
      p256dh: keys.p256dh,
      auth: keys.auth,
    },
    create: {
      userId: req.user.id,
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
    },
  });

  res.status(201).json({ success: true, data: { subscribed: true } });
});

router.post('/unsubscribe', requireAuth, validate({ body: unsubscribeSchema }), async (req, res) => {
  await prisma.pushSubscription.deleteMany({
    where: {
      endpoint: req.body.endpoint,
      userId: req.user.id,
    },
  });

  res.json({ success: true, data: { unsubscribed: true } });
});

export default router;
