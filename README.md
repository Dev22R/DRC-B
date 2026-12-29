# 🔒 DRC Secure Chat — Zero-Knowledge E2EE Messaging App

A modern, mobile-responsive, **End-to-End Encrypted (E2EE)** chat application featuring:
- **Zero-Knowledge Messages, Images & Videos** — even the database and cloud storage (Cloudflare R2) only hold unreadable encrypted bytes (`.enc` blobs).
- **24-Hour E2EE Stories / Status** (Instagram / WhatsApp style) with viewer-specific wrapped keys & privacy lists.
- **Daily Snaps & Streaks** (Snapchat style) with `view-once` / timed countdown & privacy-preserving streak tracking.
- **Passwordless Email + OTP Authentication** with JWT access tokens + HTTP-only refresh cookies.

---

## 📁 Repository Structure

```text
c:\DRC\
├── DRC\                     # Frontend (React 19 + Vite 8 + Tailwind CSS v4 + PWA)
├── DCR_Backend\             # Backend  (Node.js 24 ESM + Express 5 + Socket.IO + Prisma 6)
├── README.md                # Project overview & quick start (this file)
├── SYSTEM_DESIGN.md         # Full architecture, crypto design, DB schema & API specs
├── ARCHITECTURE_FLOW.md     # Detailed step-by-step Mermaid flows for every feature
└── PROGRESS.md              # Phase-by-phase build tracker & live status
```

---

## 🛠️ Finalized Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, Framer Motion, Lucide React, Zustand, TanStack Query, React Router v7, Axios, Socket.IO Client, Dexie.js (IndexedDB), `@noble/curves`, `@noble/hashes`, Web Crypto API (AES-256-GCM), `vite-plugin-pwa` |
| **Backend** | Node.js `v24.18.0` (ESM), Express 5, Socket.IO v4, Zod v4, Pino Logger, Helmet, CORS, Express Rate Limit, Node-Cron |
| **Database** | **PostgreSQL (Neon.tech — Singapore region)** + **Prisma ORM `v6.19.2`** |
| **Cache / Realtime** | Redis (Upstash) *(optional in dev — auto in-memory fallback)* |
| **Auth** | **Email + 6-digit OTP** (HMAC-SHA256 hashed in DB, Resend / SMTP / Console dev mode) + JWT + HTTP-only Refresh Cookie |
| **Encrypted Storage** | **Dual-mode Adapter:** Local `.enc` disk storage (`STORAGE_PROVIDER=local`) in dev → **Cloudflare R2** (`STORAGE_PROVIDER=r2`) in production (`$0` egress fee) |

---

## 🚀 Quick Start (Backend)

### 1. Prerequisites
- **Node.js** `v20+` (workspace uses `v24.18.0`)
- **Neon PostgreSQL** `DATABASE_URL` (already configured in `DCR_Backend/.env`)

### 2. Run Backend
```powershell
cd c:\DRC\DCR_Backend
npm run db:generate    # Generates Prisma Client v6.19.2
npm run db:push        # Syncs prisma/schema.prisma to Neon PostgreSQL
npm run dev            # Starts server with node --watch on http://localhost:5000
```

### 3. Verify Health
Open [http://localhost:5000/api/health](http://localhost:5000/api/health):
```json
{
  "success": true,
  "service": "dcr-backend",
  "environment": "development",
  "storageProvider": "local",
  "emailProvider": "console",
  "prismaReady": true
}
```

### 4. View Database Visually
```powershell
cd c:\DRC\DCR_Backend
npm run db:studio
```

---

## 🔑 Backend Environment Variables (`DCR_Backend/.env`)

See [`DCR_Backend/.env.example`](DCR_Backend/.env.example) for all variables:
- **Database:** `DATABASE_URL` (Neon PostgreSQL connection string with `?sslmode=require`)
- **Redis (optional):** `REDIS_URL` (leave blank in dev for in-memory fallback)
- **Auth & OTP:** `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_SECRET`, `OTP_EXPIRES_MINUTES`
- **Email Provider:** `EMAIL_PROVIDER` = `"console"` | `"resend"` | `"smtp"`
- **Storage Provider:** `STORAGE_PROVIDER` = `"local"` | `"r2"` (plus `R2_*` keys for production)

---

## ✅ Implemented Endpoints (Phase 1 Backend)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/health` | Public | Server, storage, email & Prisma readiness check |
| `POST` | `/api/auth/request-otp` | Public | Sends 6-digit OTP (60s cooldown, rate-limited, HMAC hashed) |
| `POST` | `/api/auth/verify-otp` | Public | Verifies OTP (max 5 attempts), creates/logs in user, sets cookie |
| `POST` | `/api/auth/refresh` | Cookie | Rotates refresh token & issues fresh access JWT |
| `POST` | `/api/auth/logout` | Cookie | Revokes refresh token & clears HTTP-only cookie |
| `GET` | `/api/auth/me` | Bearer | Current user profile + `hasKeyBackup` status |
| `PUT` | `/api/auth/profile` | Bearer | Set unique `username` & `displayName` |
| `PUT` | `/api/auth/key-backup` | Bearer | Save PIN-encrypted private key backup (zero-knowledge) |

**Realtime Socket.IO (JWT Auth):**
- Connects via `handshake.auth.token`
- Auto-joins `user:{id}` room & broadcasts `presence:update`
- Supports `conversation:join`, `conversation:leave`, `typing:start`, `typing:stop`

---

## 📚 Documentation & API Testing

- **Interactive Swagger UI:** `http://localhost:5000/api/docs`
- **Raw OpenAPI 3.0 JSON:** `http://localhost:5000/api/docs.json` (can also be imported directly into Postman / Insomnia)
- **Postman Collection:** [`postman/DRC_Secure_Chat.postman_collection.json`](postman/DRC_Secure_Chat.postman_collection.json) *(auto-saves `accessToken` on Verify OTP & Refresh!)*
- **[SYSTEM_DESIGN.md](SYSTEM_DESIGN.md)** — Complete architecture, zero-knowledge guarantee table, DB ER diagram, REST/Socket specs, UI/UX design & roadmap.
- **[ARCHITECTURE_FLOW.md](ARCHITECTURE_FLOW.md)** — Visual sequence diagrams for Email OTP, E2EE chat, encrypted media blobs, 24h stories, and daily snaps/streaks.
- **[PROGRESS.md](PROGRESS.md)** — Live checklist of completed phases and upcoming tasks.

---

## ⚠️ Security Notes
- **Never commit `.env` or `encrypted_storage/`** (already in `.gitignore`).
- **Private E2EE keys never leave the client unencrypted.** The server only stores public keys and an optional PIN-encrypted backup blob.
- **No plaintext media on cloud storage.** Never route E2EE media through Cloudinary/image optimizers — always upload `.enc` blobs directly to R2/S3 via presigned URLs.
