# 🔒 DRC Secure Chat — Complete System Design Specification

> **Status:** Finalized Design · Backend Phase 1 Completed & Connected to Neon PostgreSQL (`v6.19.2`)  
> **Core Goal:** Modern, mobile-responsive chat application with **Zero-Knowledge End-to-End Encryption (E2EE)** across messages, images, videos, 24-hour stories, and daily snaps.

---

## 1. Finalized Decisions

| Decision | Choice | Notes |
| :--- | :--- | :--- |
| **Database** | **PostgreSQL (Neon.tech)** | Singapore (`ap-southeast-1`), 1 GB free storage, auto-wake, zero pause issues |
| **ORM** | **Prisma `6.19.2`** | Locked exact versions for `@prisma/client` & `prisma` CLI |
| **Authentication** | **Email + 6-digit OTP** | Passwordless; HMAC-SHA256 hashed OTP, 5 min expiry, 60s cooldown, max 5 attempts |
| **Email Service** | `console` (dev) / **Resend** / SMTP | Configurable via `EMAIL_PROVIDER` in `.env` |
| **Media Storage** | **Dual Adapter:** Local `.enc` (dev) → **Cloudflare R2** (prod) | Configurable via `STORAGE_PROVIDER`; `$0` egress fees on R2 |
| **Backend Module Style** | **ESM (`"type": "module"`)** | Node.js `v24.18.0` with native `node --watch` & `node:crypto` |
| **Frontend Folder** | `c:\DRC\DRC` | React 19.3 + Vite 8.4 + Tailwind CSS v4 + PWA |
| **Backend Folder** | `c:\DRC\DCR_Backend` | Express 5 + Socket.IO v4 |

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph ClientA["Sender Device (React PWA)"]
        UIA["Modern Mobile-First UI"]
        CryptA["Crypto Engine\n(X25519 + HKDF + AES-256-GCM)"]
        IDBA["IndexedDB (Dexie)\nPrivate Keys + Local Cache"]
        UIA <--> CryptA
        CryptA <--> IDBA
    end

    subgraph ClientB["Receiver Device (React PWA)"]
        UIB["Modern Mobile-First UI"]
        CryptB["Crypto Engine\n(X25519 + HKDF + AES-256-GCM)"]
        IDBB["IndexedDB (Dexie)\nPrivate Keys + Local Cache"]
        UIB <--> CryptB
        CryptB <--> IDBB
    end

    subgraph Backend["DCR_Backend (Node.js 24 + Express 5 + Socket.IO)"]
        API["REST API Server\n(Blind Relay & Auth)"]
        WS["Socket.IO Server\n(Realtime Events)"]
        Cron["Cleanup Worker\n(24h Story & Snap Wipe)"]
    end

    subgraph Data["Data & Blind Storage Layer"]
        PG[("Neon PostgreSQL (Prisma)\nCiphertext + Public Keys + Metadata")]
        RD[("Redis (Optional in Dev)\nPresence / Rate Limit / Pub-Sub")]
        R2[("Cloudflare R2 / Local .enc\nONLY Encrypted Binary Blobs")]
    end

    ClientA -- "HTTPS (Ciphertext + Presign Req)" --> API
    ClientA <-- "WSS (Encrypted Payload)" --> WS
    ClientB -- "HTTPS" --> API
    ClientB <-- "WSS (Encrypted Payload)" --> WS

    ClientA -- "Direct PUT (.enc Blob)" --> R2
    ClientB -- "Direct GET (.enc Blob)" --> R2

    API <--> PG
    API <--> RD
    WS <--> RD
    WS <--> PG
    API -- "Generate Presigned URLs" --> R2
    Cron -- "Delete Expired Blobs" --> R2
    Cron -- "Purge Expired Rows" --> PG
```

---

## 3. Zero-Knowledge Security Model

### Who Can See What?

| Data Type | Sender | Receiver | Backend / Neon DB | Cloudflare R2 Storage |
| :--- | :---: | :---: | :---: | :---: |
| Text Message Content | ✅ Plaintext | ✅ Plaintext | ❌ Only Ciphertext | N/A |
| Image / Video Bytes | ✅ Plaintext | ✅ Plaintext | ❌ Never touches file | ❌ Random `.enc` Bytes |
| Thumbnail | ✅ Plaintext | ✅ Plaintext | ❌ Encrypted in msg | ❌ Encrypted `.enc` |
| Original Filename & MIME | ✅ Plaintext | ✅ Plaintext | ❌ Hidden in ciphertext | ❌ UUID `.enc` key |
| Private Encryption Key | ✅ Local Only | ✅ Local Only | ❌ Never sent (PIN-encrypted backup only) | N/A |
| Routing Metadata (Who → Whom, Time) | ✅ | ✅ | ⚠️ Required for delivery | ❌ |
| Snap Streak Count | ✅ | ✅ | ⚠️ Counter only (photo blind) | ❌ |

### Key Hierarchy
1. **Identity Key Pair (`IK` — X25519):** Long-term pair. Public key in `UserDevice`, private key strictly in browser `IndexedDB`.
2. **Signed PreKey (`SPK` — X25519):** Rotated periodically for forward secrecy.
3. **One-Time PreKeys (`OPK` batch):** Consumed when starting a new encrypted chat session (`PreKeyBundle`).
4. **Recovery PIN Backup (Optional):** User PIN/Passphrase → **Argon2id / PBKDF2** → encrypts private key bundle → stored in `User.encryptedKeyBackup`.
5. **Safety Number (QR Code):** SHA-256 fingerprint of both users' identity public keys to detect MITM attacks.

### Screenshot Protection Reality (Web vs Native)
- Browsers cannot 100% block OS-level screenshots.
- Web deterrents: blur-on-tab-switch, hold-to-view snaps, dynamic semi-transparent username watermark, disabled right-click/drag/long-press, immediate view-once wipe.
- Future native wrapper (Capacitor / React Native) enables Android `FLAG_SECURE` & iOS screenshot detection.

---

## 4. Database Schema (13 PostgreSQL Tables — Live on Neon)

```mermaid
erDiagram
    User ||--o{ UserDevice : owns
    User ||--o{ PreKeyBundle : publishes
    User ||--o{ RefreshToken : holds
    User ||--o{ ConversationMember : joins
    Conversation ||--o{ ConversationMember : has
    Conversation ||--o{ Message : contains
    User ||--o{ Story : authors
    Story ||--o{ StoryKey : grants
    Story ||--o{ StoryView : tracked_by
    User ||--o{ Snap : sends
    User ||--o{ Streak : maintains
```

Implemented in [`DCR_Backend/prisma/schema.prisma`](DCR_Backend/prisma/schema.prisma):
- **Auth:** `User`, `EmailOtp`, `RefreshToken`
- **E2EE Keys:** `UserDevice`, `PreKeyBundle`
- **Messaging:** `Conversation`, `ConversationMember`, `Message`
- **Stories (24h):** `Story`, `StoryKey`, `StoryView`
- **Snaps & Streaks:** `Snap`, `Streak`

---

## 5. Planned Full API Surface

| Module | Endpoint | Phase |
| :--- | :--- | :---: |
| **Health** | `GET /api/health` | ✅ Done (1) |
| **Auth** | `POST /api/auth/request-otp`, `/verify-otp`, `/refresh`, `/logout`, `GET /me`, `PUT /profile`, `PUT /key-backup` | ✅ Done (1) |
| **Keys** | `POST /api/keys/device`, `GET /api/keys/:userId`, `POST /api/keys/prekeys` | Phase 2 |
| **Users** | `GET /api/users/search?q=`, `GET /api/users/:username` | Phase 2 |
| **Chats** | `GET /api/conversations`, `POST /api/conversations/direct`, `GET /api/conversations/:id/messages` | Phase 2 |
| **Media** | `POST /api/media/presign-upload`, `POST /api/media/presign-download`, `PUT/GET /api/media/local/*` (dev) | Phase 2 |
| **Stories** | `POST /api/stories`, `GET /api/stories/feed`, `POST /api/stories/:id/view`, `DELETE /api/stories/:id` | Phase 4 |
| **Snaps** | `POST /api/snaps`, `GET /api/snaps/inbox`, `POST /api/snaps/:id/open`, `GET /api/streaks` | Phase 5 |

---

## 6. UI/UX Responsive Design System (`DRC` Frontend)

- **Theme:** Dark-first OLED Glassmorphism (`#0A0B0F` background, `rgba(255,255,255,0.05)` cards, Indigo/Violet `#6366F1 → #8B5CF6` accent, Emerald `#10B981` E2EE lock badge, Amber/Red `#F59E0B → #EF4444` streak fire).
- **Mobile (`< 768px`):** Bottom nav (`Chats`, `Stories`, `Camera`, `Friends`, `Profile`), `100dvh` keyboard-safe chat composer, swipeable Story viewer, full-screen Snap camera.
- **Desktop / Tablet (`≥ 768px`):** Split-view layout (Left sidebar + Center active chat + Right toggleable media/security drawer).
- **PWA:** Installable on Android & iOS via `vite-plugin-pwa`.

---

## 7. Backend Folder Structure (`c:\DRC\DCR_Backend`)

```text
c:\DRC\DCR_Backend\
├── prisma/
│   └── schema.prisma
├── src/
│   ├── config/
│   │   ├── env.js          # Zod v4 validated env config
│   │   ├── logger.js       # Pino logger (redacts secrets/OTPs/tokens)
│   │   ├── db.js           # Prisma Client dynamic singleton
│   │   ├── redis.js        # Optional Redis client with dev fallback
│   │   └── storage.js      # Dual-mode Local .enc / Cloudflare R2 adapter
│   ├── middlewares/
│   │   ├── auth.js         # Bearer JWT guard
│   │   ├── validate.js     # Zod request validator
│   │   ├── rateLimit.js    # API & OTP rate limiters
│   │   └── error.js        # Global error & 404 handlers
│   ├── utils/
│   │   ├── errors.js       # AppError factory helpers
│   │   ├── crypto.js       # OTP gen, HMAC-SHA256, safeEqual, UUID keys
│   │   ├── jwt.js          # Access/refresh signing & HTTP-only cookie helpers
│   │   └── mailer.js       # Console / Resend / SMTP OTP mailer
│   ├── modules/
│   │   └── auth/           # ✅ Complete Email + OTP auth module
│   │       ├── auth.schema.js
│   │       ├── auth.service.js
│   │       ├── auth.controller.js
│   │       └── auth.routes.js
│   ├── sockets/
│   │   └── index.js        # JWT-auth Socket.IO + presence + typing relay
│   ├── app.js              # Express 5 app assembly
│   └── server.js           # HTTP + Socket.IO entry + graceful shutdown
├── .env
├── .env.example
├── .gitignore
└── package.json
```
