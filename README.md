# VOXA

**A voice-first human connection, peer support and professional therapy platform.**

VOXA connects people through private WebRTC voice calls across four modes:
- **Random Anonymous Peer Matching** (`/random`): interest-weighted random pairing with anonymous aliases, earned badges, Accept/Skip prompts, conversation icebreakers, and optional post-call mutual reveal.
- **Direct Contacts by Unique ID** (`/contacts`): shareable `VOX-XXXXXX` IDs, lookup, mutual friend/contact requests, and direct voice calls.
- **Trained Peer Listeners** (`/choose-conversation`, `/explore/listeners`): free, non-clinical peer support.
- **Verified Professionals** (`/explore/professionals`, `/bookings`): paid, scheduled clinical consultations.

---

## Quick start

### Option A: Docker Compose (recommended)

```bash
docker compose up --build
#   client → http://localhost:5173
#   server → http://localhost:5001  (/health, /ready)
```

### Option B: Local development

### Prerequisites
- Node.js 20+ and npm 11+
- PostgreSQL 14+ running locally

### Setup

```bash
# 1. Install dependencies (npm workspaces: server + client)
npm install

# 2. Configure the server environment
cd server
cp .env.example .env
# Edit .env — set DATABASE_URL to your local PostgreSQL
#   e.g. postgresql://<user>@localhost:5432/voxa_dev?schema=public

# 3. Create the schema and load demo data
npx prisma migrate dev --name init
npx tsx prisma/seed.ts

# 4. Run both apps (from the repo root)
cd ..
npm run dev
#   server → http://localhost:5001  (API + Socket.IO)
#   client → http://localhost:5173  (Vite dev server, proxies /api and /socket.io)
```

### Demo accounts (seeded, password `Password@123`)

| Role | Email |
|---|---|
| Member | `member@voxa.life` |
| Member 2 | `riya@voxa.life` |
| Peer Listener | `listener.tanvi@voxa.life` |
| Peer Listener | `listener.kabir@voxa.life` |
| Therapist (verified) | `therapist.ananya@voxa.life` |
| Therapist | `therapist.rohan@voxa.life` |
| Therapist (pending) | `therapist.devika@voxa.life` |
| Admin | `admin@voxa.life` |

New listener self-registrations are **auto-approved** in development (`LISTENER_AUTO_APPROVE=true`) so they appear immediately in member discovery. Set `LISTENER_AUTO_APPROVE=false` to route every application through admin review.

### Try the two-sided flow

1. Open two browser windows (or a normal + incognito window).
2. Window A: log in as `member@voxa.life` → **New Conversation** → pick a category → *Match me now* (or **Find a Listener** → *Call now*).
3. Window B: log in as `listener.tanvi@voxa.life` → keep the dashboard open. An **incoming call** screen appears in real time; accept to connect.
4. Calls use real WebRTC audio when both sides grant microphone access. If a microphone is unavailable, the call continues as a **clearly labelled demo call** (no live audio, visibly flagged in the UI).
5. Book a professional as a member (therapist.ananya), pay via the **demo payment provider** (simulated, labelled), then manage the booking from the therapist side.

### Commands

```bash
npm run dev          # run server + client together
npm run dev:server   # API only (tsx watch)
npm run dev:client   # client only (Vite)
npm run build        # type-check + build both workspaces
npm test             # API test suite (vitest + supertest, isolated voxa_test DB)
npm run db:migrate   # prisma migrate dev (server workspace)
npm run db:seed      # reseed demo data (idempotent — truncates first)
npm run db:studio    # Prisma Studio
```

---

## Architecture

```
voxa/
├── server/                 Express + TypeScript + Prisma + Socket.IO
│   ├── prisma/
│   │   ├── schema.prisma   24 models: users, profiles, sessions, bookings,
│   │   │                   payments, refunds, payouts, reports, safety cases,
│   │   │                   notifications, consents, audit logs, settings…
│   │   ├── migrations/     reproducible SQL migrations
│   │   └── seed.ts         fictional demo data only (idempotent)
│   └── src/
│       ├── index.ts        app wiring: helmet, CORS, rate limiting, raw-body
│       │                   capture (webhook signatures), error handler
│       ├── realtime/io.ts  Socket.IO: JWT-authenticated sockets, WebRTC call
│       │                   signaling (offer/answer/ICE/accept/decline/end),
│       │                   participant validation on every relay
│       ├── middlewares/    JWT auth, role guard, centralized errors
│       └── routes/         /auth /users /listeners /professionals /categories
│                           /matching /bookings /calls /feedback /notifications
│                           /reports (incl. blocking) /payments /support-resources
│                           /admin  — all under /api/v1
└── client/                 React 18 + Vite + TypeScript + Tailwind
    └── src/
        ├── hooks/          auth context, call state machine (WebRTC + demo
        │                   mode), notifications, toasts
        ├── components/     design system (Buttons/Cards/Modals/Avatars…),
        │                   public + app layouts, call overlay UI
        └── pages/          public (12), member (13), listener (6),
                            professional (7), admin (9)
```

### System & WebRTC Signaling Flow

```mermaid
flowchart LR
  C1["Caller Browser (React + WebRTC)"] <-->|"REST /api/v1/* + Socket.IO"| API["Express + Socket.IO Server"]
  C2["Peer Browser (React + WebRTC)"] <-->|"REST /api/v1/* + Socket.IO"| API
  API <--> DB[("PostgreSQL (Prisma)")]
  C1 <-->|"P2P Audio + ICE (STUN / TURN)"| C2
```

```mermaid
sequenceDiagram
  participant A as Caller / Match B
  participant S as Express + Socket.IO
  participant B as Receiver / Waiting Peer A
  A->>S: POST /api/v1/matching/request (atomic $transaction)
  S-->>B: call:incoming (anonymous alias, badges, likes)
  B->>S: call:accept (or call:skip to re-queue)
  S-->>A: call:accepted
  A->>S: call:offer (SDP)
  S-->>B: call:offer
  B->>S: call:answer (SDP)
  S-->>A: call:answer
  A<<-->>B: Trickle ICE + P2P WebRTC Audio (getStats telemetry)
```

### Key design decisions

- **Sessions & auth** — JWT bearer tokens (7-day), bcrypt password hashing, server-side role checks on every route (`requireAuth` + `requireRole`). Role can never be self-assigned at registration; admins are provisioned internally.
- **Calls** — WebRTC peer-to-peer audio; the server only relays signaling. Every signaling event re-validates that the sender is a participant of that session. `call:incoming` rings the listener in real time. Duplicate open requests to the same host are rejected (409).
- **Payments** — provider abstraction: real Razorpay when genuine credentials are configured (order creation + HMAC-SHA256-verified webhook, idempotent by provider payment id); otherwise a **DEMO_PAY** sandbox where every transaction is labelled demo and no money moves. Bookings stay `PENDING` until server-verified capture; prices always come from the server, never the client.
- **Bookings** — full lifecycle (requested → pending → confirmed → connecting → active → completed / cancelled / declined / no-show) with server-enforced transitions, ownership checks, calendar-conflict prevention, and slot release on cancellation.
- **Safety** — reporting, blocking (both directions, enforced in matching + calling), safety-case escalation for safety-critical reports, listener guidelines acknowledgement, region-aware crisis resources (Tele-MANAS, KIRAN, AASRA…), and the product never claims to be an emergency service.
- **Privacy** — calls are never recorded; no transcripts; members are shown under anonymous names in matching contexts; admin dashboards expose aggregate metadata only; privileged actions are audit-logged.

## Environment variables (server/.env)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Token signing secret (change in production) |
| `CLIENT_URL` | Allowed CORS/socket origins (comma-separated) |
| `PORT` | API port (default 5001) |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Real Razorpay keys — when present and demo-shaped keys are removed, the provider switches from DEMO_PAY to Razorpay |
| `RAZORPAY_WEBHOOK_SECRET` | Verifies `POST /api/v1/payments/webhook/razorpay` signatures |
| `LISTENER_AUTO_APPROVE` | `true` = instant listener approval (dev), `false` = admin review (production) |
| `VITE_TURN_URL` / `VITE_TURN_USERNAME` / `VITE_TURN_CREDENTIAL` | Optional client TURN relay server credentials for NAT/firewall traversal |

## Tests

API + multi-client Socket.IO signaling tests (vitest + supertest + `socket.io-client`, isolated `voxa_test` database):

- **Authentication & Authorization** — registration, login, tampered tokens, RBAC across 4 roles, booking ownership, price tampering
- **WebRTC Signaling (Socket.IO)** — JWT socket auth, `call:accept`, `call:offer`/`call:answer`, ICE candidate relay, outsider blocking, `call:skip`, `call:timeout`, `call:active`/`call:end`
- **Random Matching & Contacts** — `VOX-XXXXXX` ID lookup, mutual contact requests, interest-weighted random pairing, identity redaction, earned badges/icebreakers, mutual post-call `stay-connected` reveal
- **Payments, Safety & Observability** — Razorpay webhook verification, `/ready` DB probe, WebRTC `telemetry` persistence, 3-report auto-escalation into `SafetyCase`, admin audit logs

```bash
npm test
```

## Production notes (read before launching)

This is an MVP-grade codebase intended for a controlled pilot. Before any commercial launch:

1. **Security & privacy review** — penetration testing, DPDP Act (India) assessment, data-retention schedule enforcement.
2. **TURN infrastructure** — production WebRTC needs a TURN server (e.g. coturn or a managed service like Cloudflare Calls/Twilio NTS) for NAT-restricted networks; STUN alone is configured today.
3. **Payments** — complete Razorpay/Stripe onboarding (marketplace/escrow rules, KYC, GST invoicing, refund rails) and swap the demo provider.
4. **Email/SMS** — verification and password-reset flows need a provider (the reset endpoint always returns success to prevent account enumeration; delivery is stubbed).
5. **Legal** — Terms, Privacy Policy, and Community Guidelines shipped here are demonstration drafts requiring qualified legal review.
6. **Scaling** — the in-memory rate limiter and socket presence map should move to Redis for multi-instance deployments.
