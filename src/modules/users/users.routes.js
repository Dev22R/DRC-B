import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  searchUsersQuerySchema,
  usernameParamSchema,
  userIdParamSchema,
  sharedMediaQuerySchema,
} from './users.schema.js';
import * as usersService from './users.service.js';

const router = Router();

router.use(requireAuth);

router.get('/search', validate({ query: searchUsersQuerySchema }), async (req, res) => {
  const { q, limit } = req.validatedQuery;
  const users = await usersService.searchUsers(req.user.id, q, limit);
  res.json({ success: true, data: { users } });
});

router.get(
  '/:userId/shared-media',
  validate({ params: userIdParamSchema, query: sharedMediaQuerySchema }),
  async (req, res) => {
    const data = await usersService.getUserSharedMedia(
      req.user.id,
      req.validatedParams.userId,
      req.validatedQuery
    );
    res.json({ success: true, data });
  }
);

router.get('/:username', validate({ params: usernameParamSchema }), async (req, res) => {
  const user = await usersService.getUserByUsername(req.validatedParams.username);
  res.json({ success: true, data: { user } });
});

export default router;
