import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import { getIO, isUserOnline } from '../../sockets/index.js';
import { sendNewMessagePush } from '../../config/push.js';
import {
  createDirectSchema,
  conversationIdParamSchema,
  messagesQuerySchema,
  sendMessageSchema,
  updateThemeSchema,
  reactMessageSchema,
} from './conversations.schema.js';
import * as convService from './conversations.service.js';

const router = Router();

router.use(requireAuth);

router.get('/', async (req, res) => {
  const conversations = await convService.listConversations(req.user.id);
  res.json({ success: true, data: { conversations } });
});

router.post('/direct', validate({ body: createDirectSchema }), async (req, res) => {
  const conversation = await convService.getOrCreateDirectConversation(
    req.user.id,
    req.body.targetUserId
  );
  res.status(201).json({ success: true, data: { conversation } });
});

router.get(
  '/:id/messages',
  validate({ params: conversationIdParamSchema, query: messagesQuerySchema }),
  async (req, res) => {
    const data = await convService.getConversationMessages(
      req.validatedParams.id,
      req.user.id,
      req.validatedQuery
    );
    res.json({ success: true, data });
  }
);

router.post(
  '/:id/messages',
  validate({ params: conversationIdParamSchema, body: sendMessageSchema }),
  async (req, res) => {
    const { message, memberIds } = await convService.createEncryptedMessage(
      req.validatedParams.id,
      req.user.id,
      req.body
    );

    // Relay encrypted message to all conversation participants via Socket.IO
    const io = getIO();
    if (io) {
      for (const uid of memberIds) {
        io.to(`user:${uid}`).emit('message:new', message);
      }
    }

    const offlineRecipients = memberIds.filter((uid) => uid !== req.user.id && !isUserOnline(uid));
    if (offlineRecipients.length > 0) {
      sendNewMessagePush({
        conversationId: req.validatedParams.id,
        senderId: req.user.id,
        recipientIds: offlineRecipients,
      });
    }

    res.status(201).json({ success: true, data: { message } });
  }
);

router.patch(
  '/:id/read',
  validate({ params: conversationIdParamSchema }),
  async (req, res) => {
    const result = await convService.markConversationRead(
      req.validatedParams.id,
      req.user.id
    );

    // Notify senders live so blue double ticks update immediately
    const io = getIO();
    if (io && result.updatedMessages.length > 0) {
      for (const m of result.updatedMessages) {
        io.to(`user:${m.senderId}`).emit('message:status', {
          messageId: m.id,
          conversationId: result.conversationId,
          status: 'READ',
        });
      }
    }

    res.json({
      success: true,
      data: {
        conversationId: result.conversationId,
        lastReadAt: result.lastReadAt,
        readCount: result.updatedMessages.length,
      },
    });
  }
);

router.delete(
  '/:id/messages/:messageId',
  validate({ params: conversationIdParamSchema }),
  async (req, res) => {
    const { messageId } = req.params;
    const result = await convService.deleteMessage(
      req.validatedParams.id,
      messageId,
      req.user.id
    );

    const io = getIO();
    if (io) {
      for (const uid of result.memberIds) {
        io.to(`user:${uid}`).emit('message:deleted', {
          conversationId: result.conversationId,
          messageId: result.messageId,
        });
      }
    }

    res.json({
      success: true,
      data: { deleted: true, messageId: result.messageId },
    });
  }
);

router.patch(
  '/:id/theme',
  validate({ params: conversationIdParamSchema, body: updateThemeSchema }),
  async (req, res) => {
    const result = await convService.updateConversationTheme(
      req.validatedParams.id,
      req.user.id,
      req.body.themeKey
    );

    // Sync theme change live on BOTH users' screens via Socket.IO
    const io = getIO();
    if (io) {
      for (const uid of result.memberIds) {
        io.to(`user:${uid}`).emit('conversation:theme', {
          conversationId: result.conversationId,
          themeKey: result.themeKey,
          changedBy: req.user.id,
        });
      }
    }

    res.json({
      success: true,
      data: {
        conversationId: result.conversationId,
        themeKey: result.themeKey,
      },
    });
  }
);

router.post(
  '/:id/messages/:messageId/react',
  validate({ params: conversationIdParamSchema, body: reactMessageSchema }),
  async (req, res) => {
    const { messageId } = req.params;
    const result = await convService.toggleMessageReaction(
      req.validatedParams.id,
      messageId,
      req.user.id,
      req.body.emoji
    );

    const io = getIO();
    if (io) {
      for (const uid of result.memberIds) {
        io.to(`user:${uid}`).emit('message:reaction', {
          conversationId: result.conversationId,
          messageId: result.messageId,
          reactions: result.reactions,
        });
      }
    }

    res.json({
      success: true,
      data: {
        messageId: result.messageId,
        reactions: result.reactions,
      },
    });
  }
);

export default router;
