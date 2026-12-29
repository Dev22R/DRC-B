/**
 * Single source of truth for DRC Secure Chat API (OpenAPI 3.0.3).
 * Keep this file and `postman/DRC_Secure_Chat.postman_collection.json`
 * updated whenever a new endpoint is added or modified.
 */
export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'DRC Secure Chat API',
    version: '1.8.0',
    description:
      'Zero-Knowledge End-to-End Encrypted (E2EE) Chat, 24h Stories & Daily Snaps backend API. ' +
      'Messages, images, videos, stories, and snaps are encrypted client-side before upload.',
  },
  servers: [
    {
      url: 'http://localhost:5000',
      description: 'Local Development Server',
    },
  ],
  tags: [
    { name: 'System', description: 'Health and server status' },
    { name: 'Auth', description: 'Mobile number + password auth, profile email verification & forgot password' },
    { name: 'Users', description: 'User discovery & public profiles' },
    { name: 'Keys', description: 'E2EE public key bundles & one-time prekeys (X3DH-style)' },
    { name: 'Conversations', description: 'Encrypted 1-to-1 chats, messages & read receipts' },
    { name: 'Media', description: 'Presigned URLs for zero-knowledge .enc media blobs' },
    { name: 'Stories', description: '24-hour E2EE Stories / Status with viewer wrapped keys' },
    { name: 'Snaps', description: 'Daily view-once / timed encrypted snaps & streak engine' },
    { name: 'Push', description: 'Background Web Push notifications (VAPID) with unseen count' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access JWT returned by POST /api/auth/verify-otp or POST /api/auth/refresh',
      },
      refreshCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'drc_refresh_token',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'BAD_REQUEST' },
              message: { type: 'string', example: 'Invalid request payload' },
            },
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
          username: { type: 'string', nullable: true, example: 'alice_dev' },
          displayName: { type: 'string', nullable: true, example: 'Alice' },
          isProfileComplete: { type: 'boolean', example: true },
          hasKeyBackup: { type: 'boolean', example: false },
          isOnline: { type: 'boolean', example: false },
          lastSeenAt: { type: 'string', format: 'date-time', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
  paths: {
    // ── SYSTEM ───────────────────────────────────────────────
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Server & Database health check',
        responses: {
          200: { description: 'Server is healthy' },
        },
      },
    },

    // ── AUTH ─────────────────────────────────────────────────
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register new account with mobile number & password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['phone', 'password'],
                properties: {
                  phone: { type: 'string', example: '9876543210' },
                  password: { type: 'string', example: 'secret123' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Account created; returns accessToken, refreshToken & user' },
          409: { description: 'Mobile number already registered' },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in with mobile number & password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['phone', 'password'],
                properties: {
                  phone: { type: 'string', example: '9876543210' },
                  password: { type: 'string', example: 'secret123' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Authenticated; returns accessToken, refreshToken & user' },
          401: { description: 'Invalid mobile number or password' },
        },
      },
    },
    '/api/auth/email/request-otp': {
      post: {
        tags: ['Auth'],
        summary: 'Send 6-digit verification code to email (inside Profile)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: { email: { type: 'string', format: 'email', example: 'alice@example.com' } },
              },
            },
          },
        },
        responses: { 200: { description: 'Verification code sent to email' } },
      },
    },
    '/api/auth/email/verify-otp': {
      post: {
        tags: ['Auth'],
        summary: 'Verify email with 6-digit code & mark isEmailVerified=true',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'otp'],
                properties: {
                  email: { type: 'string', format: 'email', example: 'alice@example.com' },
                  otp: { type: 'string', example: '123456' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Email verified successfully' } },
      },
    },
    '/api/auth/forgot-password/request-otp': {
      post: {
        tags: ['Auth'],
        summary: 'Send password reset code to a verified account email',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: { email: { type: 'string', format: 'email', example: 'alice@example.com' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Reset code sent' },
          404: { description: 'No verified account found with this email' },
        },
      },
    },
    '/api/auth/forgot-password/reset': {
      post: {
        tags: ['Auth'],
        summary: 'Verify reset code & set new password (revokes old sessions)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'otp', 'newPassword'],
                properties: {
                  email: { type: 'string', format: 'email', example: 'alice@example.com' },
                  otp: { type: 'string', example: '123456' },
                  newPassword: { type: 'string', example: 'newsecret123' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Password reset successfully' } },
      },
    },
    '/api/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate refresh cookie & issue new access JWT',
        security: [{ refreshCookie: [] }],
        responses: {
          200: { description: 'Fresh accessToken issued' },
          401: { description: 'Invalid or expired refresh token' },
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke refresh token & clear cookie',
        security: [{ refreshCookie: [] }],
        responses: { 200: { description: 'Logged out successfully' } },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get authenticated user profile',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Current user profile' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/auth/profile': {
      put: {
        tags: ['Auth'],
        summary: 'Set username & displayName',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'displayName'],
                properties: {
                  username: { type: 'string', example: 'alice_dev' },
                  displayName: { type: 'string', example: 'Alice' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Profile updated' },
          409: { description: 'Username already taken' },
        },
      },
    },
    '/api/auth/avatar': {
      put: {
        tags: ['Auth'],
        summary: 'Set or replace profile photo (deletes old avatar blob automatically)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['avatarObjectKey'],
                properties: {
                  avatarObjectKey: { type: 'string', example: 'avatar/00000000-0000-0000-0000-000000000000.enc' },
                  avatarIv: { type: 'string', example: 'plain' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Avatar saved; returns updated user' } },
      },
      delete: {
        tags: ['Auth'],
        summary: 'Remove profile photo & delete blob from storage',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Avatar removed; returns updated user' } },
      },
    },
    '/api/auth/key-backup': {
      get: {
        tags: ['Auth'],
        summary: 'Restore PIN-encrypted E2EE private key backup on a new device',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Returns encryptedKeyBackup blob (or null if not set)' },
          401: { description: 'Unauthorized' },
        },
      },
      put: {
        tags: ['Auth'],
        summary: 'Save PIN-encrypted E2EE private key backup',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['encryptedKeyBackup'],
                properties: {
                  encryptedKeyBackup: { type: 'string', example: 'base64_encrypted_backup_blob' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Backup saved' } },
      },
    },

    // ── USERS ────────────────────────────────────────────────
    '/api/users/search': {
      get: {
        tags: ['Users'],
        summary: 'Search users by username or display name',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string', example: 'alice' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 15 } },
        ],
        responses: { 200: { description: 'Matching public users list' } },
      },
    },
    '/api/users/{userId}/shared-media': {
      get: {
        tags: ['Users'],
        summary: 'View peer public detail (username/avatar only) & paginated shared media',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'userId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'type', in: 'query', schema: { type: 'string', enum: ['ALL', 'IMAGE', 'VIDEO', 'VOICE', 'FILE'], default: 'ALL' } },
          { name: 'cursor', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
        ],
        responses: {
          200: { description: 'Peer minimal info + paginated encrypted media messages' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/users/{username}': {
      get: {
        tags: ['Users'],
        summary: 'Get public profile by username',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'username', in: 'path', required: true, schema: { type: 'string', example: 'alice_dev' } },
        ],
        responses: {
          200: { description: 'Public profile' },
          404: { description: 'User not found' },
        },
      },
    },

    // ── E2EE KEYS ────────────────────────────────────────────
    '/api/keys/device': {
      post: {
        tags: ['Keys'],
        summary: 'Register or rotate device E2EE public keys',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['identityPublicKey', 'signedPreKey'],
                properties: {
                  deviceName: { type: 'string', example: 'Chrome Windows' },
                  identityPublicKey: { type: 'string', example: 'base64_x25519_identity_public_key_example' },
                  signedPreKey: { type: 'string', example: 'base64_x25519_signed_prekey_example' },
                  signedPreKeySig: { type: 'string', example: 'base64_signature_optional' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Device public keys registered' } },
      },
    },
    '/api/keys/prekeys': {
      post: {
        tags: ['Keys'],
        summary: 'Upload batch of one-time prekeys',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['preKeys'],
                properties: {
                  preKeys: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['keyId', 'publicKey'],
                      properties: {
                        keyId: { type: 'integer', example: 1 },
                        publicKey: { type: 'string', example: 'base64_x25519_one_time_prekey_example' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Prekeys uploaded' } },
      },
    },
    '/api/keys/{userId}': {
      get: {
        tags: ['Keys'],
        summary: 'Fetch recipient public key bundle (consumes 1 one-time prekey)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'userId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          200: { description: 'Recipient public key bundle' },
          404: { description: 'Recipient has no active E2EE keys' },
        },
      },
    },

    // ── CONVERSATIONS & MESSAGES ─────────────────────────────
    '/api/conversations': {
      get: {
        tags: ['Conversations'],
        summary: 'List all conversations with last encrypted message & unread count',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'User conversations' } },
      },
    },
    '/api/conversations/direct': {
      post: {
        tags: ['Conversations'],
        summary: 'Get or create a 1-to-1 encrypted conversation',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['targetUserId'],
                properties: {
                  targetUserId: { type: 'string', format: 'uuid' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Conversation returned or created' } },
      },
    },
    '/api/conversations/{id}/messages': {
      get: {
        tags: ['Conversations'],
        summary: 'Get cursor-paginated encrypted message history',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'cursor', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 40 } },
        ],
        responses: { 200: { description: 'Encrypted messages page' } },
      },
      post: {
        tags: ['Conversations'],
        summary: 'Send an encrypted message (REST fallback + Socket.IO broadcast)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['ciphertext', 'iv'],
                properties: {
                  messageType: { type: 'string', enum: ['TEXT', 'IMAGE', 'VIDEO', 'VOICE', 'FILE', 'STORY_REPLY', 'SYSTEM'], default: 'TEXT' },
                  ciphertext: { type: 'string', example: 'base64_aes_gcm_ciphertext' },
                  iv: { type: 'string', example: 'base64_12byte_iv' },
                  senderEphKey: { type: 'string', example: 'base64_ephemeral_pub_key' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Encrypted message stored and relayed' } },
      },
    },
    '/api/conversations/{id}/theme': {
      patch: {
        tags: ['Conversations'],
        summary: 'Change shared chat wallpaper/theme for both users (syncs live via Socket.IO)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['themeKey'],
                properties: {
                  themeKey: { type: 'string', enum: ['blush', 'lavender', 'peach', 'mint', 'starry'] },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Theme updated & broadcast to both participants' } },
      },
    },
    '/api/conversations/{id}/read': {
      patch: {
        tags: ['Conversations'],
        summary: 'Mark conversation messages as read (broadcasts message:status READ)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { 200: { description: 'Marked as read & senders notified via Socket.IO' } },
      },
    },
    '/api/conversations/{id}/messages/{messageId}': {
      delete: {
        tags: ['Conversations'],
        summary: 'Unsend / delete own message for everyone (clears ciphertext & broadcasts message:deleted)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'messageId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          200: { description: 'Message deleted & wiped' },
          403: { description: 'Can only delete own messages' },
          404: { description: 'Message not found' },
        },
      },
    },

    // ── MEDIA (.ENC BLOBS) ───────────────────────────────────
    '/api/media/presign-upload': {
      post: {
        tags: ['Media'],
        summary: 'Get presigned PUT URL for client-encrypted .enc blob',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  kind: { type: 'string', enum: ['media', 'story', 'snap', 'avatar'], default: 'media' },
                  sizeBytes: { type: 'integer', example: 245760 },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Returns objectKey and short-lived PUT URL' } },
      },
    },
    '/api/media/presign-download': {
      post: {
        tags: ['Media'],
        summary: 'Get presigned GET URL for client-encrypted .enc blob',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['objectKey'],
                properties: {
                  objectKey: { type: 'string', example: 'media/00000000-0000-0000-0000-000000000000.enc' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Returns short-lived GET URL' } },
      },
    },
    '/api/media/local/{encodedKey}': {
      put: {
        tags: ['Media'],
        summary: '[Dev Only] Upload raw encrypted .enc blob to local storage',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'encodedKey', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/octet-stream': {
              schema: { type: 'string', format: 'binary' },
            },
          },
        },
        responses: { 201: { description: 'Encrypted blob saved locally' } },
      },
      get: {
        tags: ['Media'],
        summary: '[Dev Only] Download raw encrypted .enc blob from local storage',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'encodedKey', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: { description: 'Raw encrypted binary stream' },
          404: { description: 'Blob not found' },
        },
      },
    },

    // ── STORIES (24H E2EE) ───────────────────────────────────
    '/api/stories': {
      post: {
        tags: ['Stories'],
        summary: 'Publish a 24-hour E2EE story with per-viewer wrapped keys',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['objectKey', 'mediaType', 'iv', 'wrappedKeys'],
                properties: {
                  objectKey: { type: 'string', example: 'story/00000000-0000-0000-0000-000000000000.enc' },
                  mediaType: { type: 'string', enum: ['IMAGE', 'VIDEO'] },
                  iv: { type: 'string', example: 'base64_12byte_iv' },
                  encryptedCaption: { type: 'string', example: 'base64_encrypted_caption' },
                  visibility: { type: 'string', enum: ['ALL', 'CLOSE_FRIENDS', 'CUSTOM'], default: 'ALL' },
                  wrappedKeys: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['viewerId', 'wrappedStoryKey'],
                      properties: {
                        viewerId: { type: 'string', format: 'uuid' },
                        wrappedStoryKey: { type: 'string', example: 'base64_wrapped_story_key' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Story created & story:new emitted to viewers' } },
      },
    },
    '/api/stories/feed': {
      get: {
        tags: ['Stories'],
        summary: 'Get active 24h stories grouped by author (with caller wrappedStoryKey)',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Grouped story rings feed' } },
      },
    },
    '/api/stories/{id}/view': {
      post: {
        tags: ['Stories'],
        summary: 'Mark an authorized story as viewed',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { 200: { description: 'Story marked viewed' } },
      },
    },
    '/api/stories/{id}/views': {
      get: {
        tags: ['Stories'],
        summary: 'Get story viewer list (author only)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { 200: { description: 'Viewer list with timestamps' } },
      },
    },
    '/api/stories/{id}': {
      delete: {
        tags: ['Stories'],
        summary: 'Delete own story & permanently remove its .enc blob',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { 200: { description: 'Story deleted' } },
      },
    },

    // ── DAILY SNAPS & STREAKS ────────────────────────────────
    '/api/snaps': {
      post: {
        tags: ['Snaps'],
        summary: 'Send a view-once / timed E2EE snap & update streak',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['receiverId', 'objectKey', 'iv', 'encryptedMeta'],
                properties: {
                  receiverId: { type: 'string', format: 'uuid' },
                  objectKey: { type: 'string', example: 'snap/00000000-0000-0000-0000-000000000000.enc' },
                  iv: { type: 'string', example: 'base64_12byte_iv' },
                  encryptedMeta: { type: 'string', example: 'base64_encrypted_snap_key_and_caption' },
                  viewTimerSec: { type: 'integer', minimum: 0, maximum: 15, default: 5 },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Snap created, streak updated, snap:received emitted' } },
      },
    },
    '/api/snaps/inbox': {
      get: {
        tags: ['Snaps'],
        summary: 'Get unopened received snaps & recent sent snaps status',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Snap inbox' } },
      },
    },
    '/api/snaps/{id}/open': {
      post: {
        tags: ['Snaps'],
        summary: 'Open snap (one-time) & get presigned download URL',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          200: { description: 'Returns snap meta, viewTimerSec, and presigned GET URL' },
          400: { description: 'Snap already opened' },
        },
      },
    },
    '/api/snaps/{id}/wipe': {
      delete: {
        tags: ['Snaps'],
        summary: 'Permanently wipe snap row & .enc blob after viewing',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { 200: { description: 'Snap wiped permanently' } },
      },
    },
    '/api/streaks': {
      get: {
        tags: ['Snaps'],
        summary: 'Get active friend streaks with expiry warning flag',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Active streaks list' } },
      },
    },

    // ── WEB PUSH NOTIFICATIONS ───────────────────────────────
    '/api/push/vapid-key': {
      get: {
        tags: ['Push'],
        summary: 'Get public VAPID key for browser push subscription',
        responses: { 200: { description: 'Returns enabled flag & publicKey' } },
      },
    },
    '/api/push/subscribe': {
      post: {
        tags: ['Push'],
        summary: 'Save Web Push subscription for current user device',
        security: [{ bearerAuth: [] }],
        responses: { 201: { description: 'Subscribed successfully' } },
      },
    },
    '/api/push/unsubscribe': {
      post: {
        tags: ['Push'],
        summary: 'Remove Web Push subscription',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Unsubscribed successfully' } },
      },
    },
  },
};
