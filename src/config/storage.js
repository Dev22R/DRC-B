import fs from 'node:fs/promises';
import path from 'node:path';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from './env.js';

let s3Client = null;

function getRemoteBucket() {
  return env.STORAGE_PROVIDER === 'supabase'
    ? env.SUPABASE_S3_BUCKET
    : env.R2_BUCKET_NAME;
}

function getS3Client() {
  if (s3Client) return s3Client;

  if (env.STORAGE_PROVIDER === 'supabase') {
    if (
      !env.SUPABASE_S3_ENDPOINT ||
      !env.SUPABASE_S3_ACCESS_KEY_ID ||
      !env.SUPABASE_S3_SECRET_ACCESS_KEY
    ) {
      throw new Error('Supabase S3 credentials are missing in environment variables');
    }
    s3Client = new S3Client({
      forcePathStyle: true,
      region: env.SUPABASE_S3_REGION || 'ap-southeast-1',
      endpoint: env.SUPABASE_S3_ENDPOINT,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId: env.SUPABASE_S3_ACCESS_KEY_ID,
        secretAccessKey: env.SUPABASE_S3_SECRET_ACCESS_KEY,
      },
    });
    return s3Client;
  }

  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
    throw new Error('Cloudflare R2 credentials are missing in environment variables');
  }

  s3Client = new S3Client({
    region: 'auto',
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
  });
  return s3Client;
}

export function resolveLocalPath(objectKey) {
  const safeKey = objectKey.replace(/^(\.\.[/\\])+/, '').replace(/[/\\]/g, path.sep);
  return path.resolve(env.LOCAL_STORAGE_DIR, safeKey);
}

const isRemote = () => env.STORAGE_PROVIDER === 'supabase' || env.STORAGE_PROVIDER === 'r2';

/**
 * Triple-mode zero-knowledge blob storage adapter:
 *  - "local"    : dev disk storage
 *  - "supabase" : Supabase private S3-compatible bucket (zero credit card!)
 *  - "r2"       : Cloudflare R2 bucket (zero egress fees!)
 * Always stores ONLY client-encrypted .enc binary blobs.
 */
export const storage = {
  provider: env.STORAGE_PROVIDER,

  async getUploadUrl(objectKey, expiresIn = env.PRESIGN_EXPIRES_SECONDS) {
    if (isRemote()) {
      const command = new PutObjectCommand({
        Bucket: getRemoteBucket(),
        Key: objectKey,
        ContentType: 'application/octet-stream',
      });
      const url = await getSignedUrl(getS3Client(), command, { expiresIn });
      return { url, method: 'PUT', objectKey, provider: env.STORAGE_PROVIDER };
    }

    return {
      url: `/api/media/local/${encodeURIComponent(objectKey)}`,
      method: 'PUT',
      objectKey,
      provider: 'local',
    };
  },

  async getDownloadUrl(objectKey, expiresIn = env.PRESIGN_EXPIRES_SECONDS) {
    if (isRemote()) {
      const command = new GetObjectCommand({
        Bucket: getRemoteBucket(),
        Key: objectKey,
      });
      const url = await getSignedUrl(getS3Client(), command, { expiresIn });
      return { url, method: 'GET', objectKey, provider: env.STORAGE_PROVIDER };
    }

    return {
      url: `/api/media/local/${encodeURIComponent(objectKey)}`,
      method: 'GET',
      objectKey,
      provider: 'local',
    };
  },

  async deleteObject(objectKey) {
    if (isRemote()) {
      await getS3Client().send(
        new DeleteObjectCommand({
          Bucket: getRemoteBucket(),
          Key: objectKey,
        })
      );
      return true;
    }

    const filePath = resolveLocalPath(objectKey);
    await fs.rm(filePath, { force: true });
    return true;
  },
};
