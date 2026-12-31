import { Router } from 'express';
import { prisma } from '../../config/db.js';
import { requireAuth } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import { getIO } from '../../sockets/index.js';
import { createSnapSchema, snapIdParamSchema } from './snaps.schema.js';
import * as snapsService from './snaps.service.js';

const router = Router();

router.use(requireAuth);

router.post('/', validate({ body: createSnapSchema }), async (req, res) => {
  const { snap, streakCount } = await snapsService.sendSnap(req.user.id, req.body);

  const io = getIO();
  if (io) {
    io.to(`user:${snap.receiverId}`).emit('snap:received', {
      snapId: snap.id,
      senderId: snap.senderId,
      viewTimerSec: snap.viewTimerSec,
      streakCount,
      expiresAt: snap.expiresAt,
    });
  }

  res.status(201).json({ success: true, data: { snap, streakCount } });
});

router.get('/inbox', async (req, res) => {
  const data = await snapsService.getSnapInbox(req.user.id);
  res.json({ success: true, data });
});

router.post('/:id/open', validate({ params: snapIdParamSchema }), async (req, res) => {
  const result = await snapsService.openSnap(req.validatedParams.id, req.user.id);

  const io = getIO();
  if (io) {
    io.to(`user:${result.snap.senderId}`).emit('snap:opened', {
      snapId: result.snap.id,
      openedAt: result.snap.openedAt,
    });
  }

  res.json({ success: true, data: result });
});

router.delete('/:id/wipe', validate({ params: snapIdParamSchema }), async (req, res) => {
  const result = await snapsService.wipeSnap(req.validatedParams.id, req.user.id);
  res.json({ success: true, data: result });
});

router.post('/:id/screenshot', validate({ params: snapIdParamSchema }), async (req, res) => {
  const snap = await prisma.snap.findUnique({
    where: { id: req.validatedParams.id },
    select: { id: true, senderId: true, receiverId: true },
  });
  if (snap && snap.receiverId === req.user.id) {
    await prisma.snap.update({
      where: { id: snap.id },
      data: { screenshotNotifiedAt: new Date() },
    });
    const io = getIO();
    if (io) {
      io.to(`user:${snap.senderId}`).emit('snap:screenshot', {
        snapId: snap.id,
        byUserId: req.user.id,
      });
    }
  }
  res.json({ success: true, data: { notified: true } });
});

export default router;
