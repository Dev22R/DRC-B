import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import { getIO } from '../../sockets/index.js';
import { createStorySchema, storyIdParamSchema } from './stories.schema.js';
import * as storiesService from './stories.service.js';

const router = Router();

router.use(requireAuth);

router.post('/', validate({ body: createStorySchema }), async (req, res) => {
  const { story, viewerIds } = await storiesService.createStory(req.user.id, req.body);

  const io = getIO();
  if (io) {
    for (const viewerId of viewerIds) {
      io.to(`user:${viewerId}`).emit('story:new', {
        storyId: story.id,
        authorId: story.authorId,
        mediaType: story.mediaType,
        expiresAt: story.expiresAt,
      });
    }
  }

  res.status(201).json({ success: true, data: { story } });
});

router.get('/feed', async (req, res) => {
  const feed = await storiesService.getStoriesFeed(req.user.id);
  res.json({ success: true, data: { feed } });
});

router.post('/:id/view', validate({ params: storyIdParamSchema }), async (req, res) => {
  const view = await storiesService.markStoryViewed(req.validatedParams.id, req.user.id);
  res.json({ success: true, data: { view } });
});

router.get('/:id/views', validate({ params: storyIdParamSchema }), async (req, res) => {
  const views = await storiesService.getStoryViews(req.validatedParams.id, req.user.id);
  res.json({ success: true, data: { views } });
});

router.delete('/:id', validate({ params: storyIdParamSchema }), async (req, res) => {
  const result = await storiesService.deleteStory(req.validatedParams.id, req.user.id);
  res.json({ success: true, data: result });
});

export default router;
