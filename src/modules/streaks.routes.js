import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { getUserStreaks } from './snaps/snaps.service.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const streaks = await getUserStreaks(req.user.id);
  res.json({ success: true, data: { streaks } });
});

export default router;
