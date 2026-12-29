import { prisma } from '../../config/db.js';
import { notFound } from '../../utils/errors.js';

export async function registerDevice(userId, payload) {
  // Check if user already has an active device with same identity key
  const existing = await prisma.userDevice.findFirst({
    where: { userId, identityPublicKey: payload.identityPublicKey },
  });

  if (existing) {
    return prisma.userDevice.update({
      where: { id: existing.id },
      data: {
        deviceName: payload.deviceName,
        signedPreKey: payload.signedPreKey,
        signedPreKeySig: payload.signedPreKeySig ?? null,
        isActive: true,
        lastActiveAt: new Date(),
      },
      select: {
        id: true,
        deviceName: true,
        identityPublicKey: true,
        signedPreKey: true,
        lastActiveAt: true,
      },
    });
  }

  return prisma.userDevice.create({
    data: {
      userId,
      deviceName: payload.deviceName,
      identityPublicKey: payload.identityPublicKey,
      signedPreKey: payload.signedPreKey,
      signedPreKeySig: payload.signedPreKeySig ?? null,
    },
    select: {
      id: true,
      deviceName: true,
      identityPublicKey: true,
      signedPreKey: true,
      lastActiveAt: true,
    },
  });
}

export async function uploadPreKeys(userId, preKeys) {
  const result = await prisma.preKeyBundle.createMany({
    data: preKeys.map((k) => ({
      userId,
      keyId: k.keyId,
      publicKey: k.publicKey,
    })),
    skipDuplicates: true,
  });

  const remaining = await prisma.preKeyBundle.count({
    where: { userId, consumedAt: null },
  });

  return { added: result.count, availablePreKeys: remaining };
}

export async function getPublicKeyBundle(targetUserId) {
  const device = await prisma.userDevice.findFirst({
    where: { userId: targetUserId, isActive: true },
    orderBy: { lastActiveAt: 'desc' },
    select: {
      id: true,
      deviceName: true,
      identityPublicKey: true,
      signedPreKey: true,
      signedPreKeySig: true,
    },
  });

  if (!device) {
    throw notFound('Recipient has not published E2EE public keys yet');
  }

  // Atomically consume one unconsumed one-time prekey if available
  const preKey = await prisma.$transaction(async (tx) => {
    const candidate = await tx.preKeyBundle.findFirst({
      where: { userId: targetUserId, consumedAt: null },
      orderBy: { createdAt: 'asc' },
    });
    if (!candidate) return null;

    await tx.preKeyBundle.update({
      where: { id: candidate.id },
      data: { consumedAt: new Date() },
    });
    return { keyId: candidate.keyId, publicKey: candidate.publicKey };
  });

  return {
    userId: targetUserId,
    deviceId: device.id,
    deviceName: device.deviceName,
    identityPublicKey: device.identityPublicKey,
    signedPreKey: device.signedPreKey,
    signedPreKeySig: device.signedPreKeySig,
    oneTimePreKey: preKey,
  };
}
