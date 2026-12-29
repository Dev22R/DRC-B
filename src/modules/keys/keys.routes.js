import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  registerDeviceSchema,
  uploadPreKeysSchema,
  userIdParamSchema,
} from './keys.schema.js';
import * as keysService from './keys.service.js';

const router = Router();

router.use(requireAuth);

router.post('/device', validate({ body: registerDeviceSchema }), async (req, res) => {
  const device = await keysService.registerDevice(req.user.id, req.body);
  res.status(201).json({ success: true, data: { device } });
});

router.post('/prekeys', validate({ body: uploadPreKeysSchema }), async (req, res) => {
  const result = await keysService.uploadPreKeys(req.user.id, req.body.preKeys);
  res.status(201).json({ success: true, data: result });
});

router.get('/:userId', validate({ params: userIdParamSchema }), async (req, res) => {
  const bundle = await keysService.getPublicKeyBundle(req.validatedParams.userId);
  res.json({ success: true, data: { bundle } });
});

export default router;
