# 🔄 DRC Secure Chat — Detailed Architecture & Data Flows

Is file mein har core feature ka step-by-step **visual flow** aur **security rule** diya gaya hai taaki frontend aur backend integration 100% clear rahe.

---

## 1. Passwordless Email + OTP Authentication Flow

```mermaid
sequenceDiagram
    participant U as User (React App)
    participant API as DCR_Backend
    participant DB as Neon PostgreSQL
    participant Mail as Mailer (Console/Resend/SMTP)

    U->>API: POST /api/auth/request-otp { email }
    Note over API: Check 60s cooldown & rate limit
    API->>API: Generate 6-digit crypto OTP
    API->>API: HMAC-SHA256(email:otp, OTP_SECRET)
    API->>DB: Insert EmailOtp (otpHash, expiresAt +5m)
    API->>Mail: Send OTP email
    API-->>U: 200 OK { expiresInSeconds: 300 }

    U->>API: POST /api/auth/verify-otp { email, otp }
    API->>DB: Fetch latest unconsumed EmailOtp
    Note over API: Check expiry & maxAttempts (5)<br/>Constant-time hash compare
    API->>DB: Mark EmailOtp consumedAt = now
    API->>DB: Find or Create User
    API->>DB: Save SHA-256(refreshToken)
    API-->>U: 200 OK + accessToken + HTTP-only Refresh Cookie

    alt New user (isProfileComplete == false)
        U->>API: PUT /api/auth/profile { username, displayName }
        U->>U: Generate X25519 Identity + PreKeys in IndexedDB
        U->>API: POST /api/keys/device (Public Keys ONLY)
        opt User sets Recovery PIN
            U->>U: Encrypt private keys with PIN (Argon2id/PBKDF2)
            U->>API: PUT /api/auth/key-backup { encryptedKeyBackup }
        end
    end
```

---

## 2. Encrypted Text Message Flow (Zero-Knowledge)

```mermaid
sequenceDiagram
    participant A as Sender Browser
    participant S as DCR_Backend + Socket.IO
    participant DB as Neon PostgreSQL
    participant B as Receiver Browser

    A->>S: GET /api/keys/:receiverId
    S-->>A: { identityPublicKey, signedPreKey, oneTimePreKey }
    Note over A: 1. Generate ephemeral X25519 keypair<br/>2. ECDH(ephPriv, receiverPub) -> SharedSecret<br/>3. HKDF-SHA256 -> MessageKey (32 bytes)<br/>4. AES-256-GCM encrypt(plaintext, MessageKey, random 12B IV)
    A->>S: socket.emit("message:send", { conversationId, ciphertext, iv, senderEphKey })
    S->>DB: Insert Message (server CANNOT decrypt!)
    S-->>B: socket.emit("message:new", message)
    Note over B: 5. ECDH(receiverPriv, senderEphKey) -> Same SharedSecret<br/>6. HKDF-SHA256 -> Same MessageKey<br/>7. AES-256-GCM decrypt -> Plaintext!
    B-->>S: socket.emit("message:ack", { messageId, status: "DELIVERED" })
    S->>DB: Update status = DELIVERED
    S-->>A: socket.emit("message:status", { messageId, status: "DELIVERED" })
```

---

## 3. Encrypted Image / Video Flow (Zero-Knowledge Storage)

```mermaid
sequenceDiagram
    participant A as Sender Browser
    participant S as DCR_Backend
    participant ST as Local .enc / Cloudflare R2
    participant B as Receiver Browser

    Note over A: 1. Compress image & generate tiny thumbnail locally<br/>2. Generate random 256-bit MediaKey (MK) + 96-bit IV<br/>3. Encrypt bytes with AES-256-GCM -> blob.enc<br/>4. Compute SHA-256 checksum of plaintext
    A->>S: POST /api/media/presign-upload { kind: "media", sizeBytes }
    S-->>A: { objectKey: "media/uuid.enc", url, method: "PUT" }
    A->>ST: PUT blob.enc directly to presigned URL
    Note over ST: Storage ONLY sees random encrypted bytes!
    Note over A: 5. Build JSON { objectKey, MK, IV, mime, size, thumbEnc, sha256 }<br/>6. Encrypt this JSON as normal E2EE message
    A->>S: socket.emit("message:send", { type: "IMAGE", ciphertext, ... })
    S-->>B: Delivers encrypted message
    Note over B: 7. Decrypt JSON -> gets objectKey, MK, IV, sha256
    B->>S: POST /api/media/presign-download { objectKey }
    Note over S: Verifies receiver belongs to conversation
    S-->>B: { url (60s expiry), method: "GET" }
    B->>ST: GET blob.enc
    Note over B: 8. AES-256-GCM decrypt locally & verify SHA-256<br/>9. Render via URL.createObjectURL(decryptedBlob)
```

---

## 4. 24-Hour E2EE Story / Status Flow

```mermaid
sequenceDiagram
    participant A as Author Browser
    participant S as DCR_Backend
    participant ST as Local .enc / Cloudflare R2
    participant V as Allowed Viewer

    Note over A: 1. Generate random StoryKey (SK) + IV<br/>2. Encrypt photo/video with SK -> stories/uuid.enc
    A->>S: POST /api/media/presign-upload { kind: "story" }
    A->>ST: PUT encrypted story blob
    Note over A: 3. For each allowed viewer:<br/>wrap (encrypt) SK with viewer's public key
    A->>S: POST /api/stories { objectKey, iv, mediaType, visibility, wrappedKeys[] }
    S-->>V: socket.emit("story:new", { authorId, storyId })

    V->>S: GET /api/stories/feed
    Note over S: Returns ONLY stories where caller has a StoryKey row
    S-->>V: { story, myWrappedStoryKey }
    V->>ST: GET stories/uuid.enc via presigned GET
    Note over V: Unwrap SK with own private key -> decrypt story!
    V->>S: POST /api/stories/:id/view
```

**Auto-Expiry:** Cron job + Cloudflare R2 Lifecycle Rule permanently delete both the DB row and `.enc` blob **24 hours** after creation.

---

## 5. Daily Snap & Streak Flow (Snapchat Style)

```mermaid
sequenceDiagram
    participant A as Sender Browser
    participant S as DCR_Backend
    participant ST as Local .enc / Cloudflare R2
    participant B as Receiver Browser

    Note over A: 1. Capture live camera photo + draw/text overlay on Canvas<br/>2. Flatten to JPEG & encrypt with random SnapKey (AES-256-GCM)
    A->>ST: PUT encrypted snap blob -> snaps/uuid.enc
    A->>S: POST /api/snaps { receiverId, objectKey, iv, encryptedMeta, viewTimerSec }
    Note over S: Updates Streak metadata:<br/>If both A & B sent a snap within 24h window -> streakCount++
    S-->>B: socket.emit("snap:received", { snapId, streakCount })

    B->>S: POST /api/snaps/:id/open
    S-->>B: { presignedGetUrl, viewTimerSec }
    S-->>A: socket.emit("snap:opened", { snapId })
    Note over B: Countdown timer runs (3s/5s/10s or View Once)<br/>Dynamic username watermark + blur on tab switch
    Note over S: Schedules permanent delete of snaps/uuid.enc<br/>once viewed/expired!
```

---

## 6. Socket.IO Event Reference

| Event | Direction | Payload | Purpose |
| :--- | :---: | :--- | :--- |
| `presence:update` | Server → All | `{ userId, isOnline, lastSeenAt? }` | Online/Offline indicator |
| `conversation:join` | Client → Server | `{ conversationId }` | Subscribe to chat room |
| `conversation:leave` | Client → Server | `{ conversationId }` | Unsubscribe from chat room |
| `typing:start` / `typing:stop` | Bidirectional | `{ conversationId, userId? }` | Live typing indicator |
| `message:send` | Client → Server | `{ conversationId, messageType, ciphertext, iv, senderEphKey }` | *(Phase 2)* Send E2EE message |
| `message:new` | Server → Client | Saved encrypted message object | *(Phase 2)* Deliver E2EE message |
| `message:ack` | Client → Server | `{ messageId, status }` | *(Phase 2)* Delivered / Read ack |
| `message:status` | Server → Client | `{ messageId, status }` | *(Phase 2)* Update ticks |
| `story:new` | Server → Client | `{ authorId, storyId }` | *(Phase 4)* Live story ring update |
| `snap:received` / `snap:opened` | Server → Client | `{ snapId, streakCount? }` | *(Phase 5)* Live snap alerts |
