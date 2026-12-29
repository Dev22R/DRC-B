import fs from 'node:fs/promises';
import { existsSync, createReadStream } from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import { env } from '../../config/env.js';
import { prisma } from '../../config/db.js';
import { storage, resolveLocalPath } from '../../config/storage.js';
import { generateObjectKey } from '../../utils/crypto.js';
import { forbidden, notFound } from '../../utils/errors.js';
import { presignUploadSchema, presignDownloadSchema } from './media.schema.js';

const router = Router();

router.use(requireAuth);

async function assertCanDownloadObject(objectKey, userId) {
  if (objectKey.startsWith('story/')) {
    const story = await prisma.story.findUnique({
      where: { objectKey },
      select: {
        authorId: true,
        expiresAt: true,
        keys: { where: { viewerId: userId }, select: { id: true } },
      },
    });
    if (!story || story.expiresAt.getTime() < Date.now()) {
      throw notFound('Story media not found or expired');
    }
    if (story.authorId !== userId && story.keys.length === 0) {
      throw forbidden('Not authorized to download this story media');
    }
    return;
  }

  if (objectKey.startsWith('snap/')) {
    const snap = await prisma.snap.findUnique({
      where: { objectKey },
      select: { senderId: true, receiverId: true, expiresAt: true },
    });
    if (!snap || snap.expiresAt.getTime() < Date.now()) {
      throw notFound('Snap media not found or expired');
    }
    if (snap.senderId !== userId && snap.receiverId !== userId) {
      throw forbidden('Not authorized to download this snap media');
    }
  }
}

// Generate short-lived upload URL for client-encrypted .enc blob
router.post(
  '/presign-upload',
  validate({ body: presignUploadSchema }),
  async (req, res) => {
    const objectKey = generateObjectKey(req.body.kind);
    const signed = await storage.getUploadUrl(objectKey);
    res.json({
      success: true,
      data: {
        ...signed,
        expiresInSeconds: env.PRESIGN_EXPIRES_SECONDS,
        note: 'Upload ONLY client-side AES-256-GCM encrypted bytes (application/octet-stream).',
      },
    });
  }
);

// Generate short-lived download URL for client-encrypted .enc blob
router.post(
  '/presign-download',
  validate({ body: presignDownloadSchema }),
  async (req, res) => {
    await assertCanDownloadObject(req.body.objectKey, req.user.id);
    const signed = await storage.getDownloadUrl(req.body.objectKey);
    res.json({
      success: true,
      data: {
        ...signed,
        expiresInSeconds: env.PRESIGN_EXPIRES_SECONDS,
      },
    });
  }
);

// Local dev-only encrypted blob PUT/GET (disabled when STORAGE_PROVIDER=r2)
const rawBlobParser = express.raw({
  type: '*/*',
  limit: '50mb',
});

function validateLocalKey(rawKey) {
  const decoded = decodeURIComponent(rawKey);
  if (!/^(media|story|snap|avatar)\/[a-zA-Z0-9_-]+\.enc$/.test(decoded)) {
    return null;
  }
  return decoded;
}

router.put('/local/:encodedKey', rawBlobParser, async (req, res) => {
  if (env.STORAGE_PROVIDER !== 'local') {
    throw forbidden('Local storage endpoint is disabled in R2 mode');
  }
  const objectKey = validateLocalKey(req.params.encodedKey);
  if (!objectKey) {
    throw forbidden('Invalid object key format');
  }

  const filePath = resolveLocalPath(objectKey);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, req.body);

  res.status(201).json({
    success: true,
    data: { objectKey, bytesStored: req.body?.length ?? 0 },
  });
});

router.get('/local/:encodedKey', async (req, res) => {
  if (env.STORAGE_PROVIDER !== 'local') {
    throw forbidden('Local storage endpoint is disabled in R2 mode');
  }
  const objectKey = validateLocalKey(req.params.encodedKey);
  if (!objectKey) {
    throw forbidden('Invalid object key format');
  }

  const filePath = resolveLocalPath(objectKey);
  if (!existsSync(filePath)) {
    throw notFound('Encrypted blob not found');
  }

  res.setHeader('Content-Type', 'application/octet-stream');
  createReadStream(filePath).pipe(res);
});

export default router;
