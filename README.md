# Authrix Backend

Authrix is a Node.js + Express + MongoDB auth + RBAC backend for developers. It handles user authentication, profiles, email/OTP verification, subscriptions (via Razorpay), and API key management for third-party developers.

The full machine-readable contract lives in [`openapi.yaml`](./openapi.yaml) — import it into Postman or Swagger UI to explore every endpoint with request/response schemas.

## Stack

- **Runtime:** Node.js (ESM, `"type": "module"`)
- **Framework:** Express 5
- **Database:** MongoDB via Mongoose 9, with PostgreSQL (Drizzle) + Redis for supporting subsystems
- **Validation:** Zod
- **Auth:** JWT access/refresh tokens, bcrypt password hashing, 2FA (TOTP via Speakeasy)
- **Queueing:** BullMQ + Redis
- **Rate limiting:** express-rate-limit + rate-limit-redis
- **Email/SMS:** Nodemailer, Twilio
- **Media:** Cloudinary (via Multer/streamifier)
- **Payments:** Razorpay

## Getting started

```bash
# install dependencies
npm install

# copy and fill in your environment variables
cp .env.example .env

# run the dev server (tsx watch)
npm run dev
```

The server listens on `http://localhost:3000` by default.

> **API keys:** Keys created before v2 (format `tk_<env>_<publicId>_<secret>`) must be recreated — old bcrypt-hashed keys are rejected.

### Scripts

| Command                 | Description                                   |
| ----------------------- | --------------------------------------------- |
| `npm run dev`           | Start dev server with file watching            |
| `npm run start`         | Run the compiled output (`dist/server.js`)     |
| `npm run build`         | Compile TypeScript (`tsc`)                     |
| `npm run typecheck`     | Type-check without emitting                    |
| `npm run lint`          | Run ESLint over `.ts` files                    |
| `npm test`              | Run Phase 7–9 regression tests                  |
| `npm run clear`         | Reset the database (`dbresetScript.ts`)        |
| `npm run seed:admin`    | Seed an admin user                             |
| `npm run test:metrics`  | Exercise the metrics pipeline                  |
| `npm run test:bhash`    | bcrypt sanity check                            |

## REST API overview

All routes are prefixed by `/api/v1`. The API is grouped into four tag areas documented in `openapi.yaml`:

| Tag            | Description                                        |
| -------------- | -------------------------------------------------- |
| **Auth**       | Register, login/logout, account management, profile updates, forgot-password, OTP resend, token refresh |
| **General**    | Health check, contact-us, is-user, check-username  |
| **Subscription** | Create/upgrade order, verify payment, payment webhook |
| **Api Keys**   | Create, list, revoke, update, and delete API keys   |

### Key auth endpoints

- `POST /api/v1/auth/register` — new user registration (OTP email verification)
- `POST /api/v1/auth/login` — login; returns JWT cookies (`acToken` / refresh token)
- `POST /api/v1/auth/token/refresh` — rotate an expired access token
- `POST /api/v1/auth/logout` — end the current session

### API keys

`x-api-key` requests authenticate against a bcrypt-hashed key. The controller generates a plaintext key (prefixed `tk_`), the schema hashes it before persistence, and the middleware narrows lookup by the 8-char prefix then `bcrypt.compare`s for verification. Keys carry `scopes` (READ / WRITE / DELETE / ADMIN) and an optional allowed-IP whitelist.

### Client end-user sessions

Client end-user login returns a 15-minute bearer access token and a rotating opaque refresh token. Send the tenant API key on every `/api/v1/client/auth` request; send `Authorization: Bearer <accessToken>` for account changes and logout. The client access-token signing key is separate from dashboard JWT secrets and must be configured as `CLIENT_JWT_SECRET`. Refresh tokens are returned in JSON and are not set as cookies.

### Tenant data storage

The active subscription plan selects where client end-user records are stored:

| Plan | Storage |
| --- | --- |
| Free | Shared MongoDB `client_users` collection, scoped by tenant ID |
| Basic | Tenant-specific MongoDB collection |
| Pro | Tenant-provided PostgreSQL database when configured; otherwise a tenant-specific MongoDB collection |

To configure PostgreSQL for a Pro tenant, send the connection URL to `POST /api/v1/client/admin/database/postgres` in the `connectionString` field. The endpoint requires an active Pro subscription, tests the connection before saving, and does not return the URL. Use `DELETE /api/v1/client/admin/database/postgres` to remove it and return the tenant to MongoDB storage. Both endpoints are protected by the client-admin authentication middleware.

Authrix encrypts the saved URL with AES-256-GCM and uses verified TLS for PostgreSQL connections. Hosts must resolve only to public IPv4 addresses. Tenant connection pools are bounded and cached. If a configured PostgreSQL database becomes unavailable, requests fail rather than silently switching to MongoDB; this avoids writing to two stores. Removing or changing a connection does not migrate existing user records, so migrate tenant data before switching databases.

### Subscription payments

Create paid orders with `POST /api/v1/subscription/order` and verify them with `POST /api/v1/subscription/order/verify`. Creating an order does not change the active subscription; it is applied only after Razorpay confirms the payment. Subscription and user updates are committed with the payment-order gate in a MongoDB transaction, so the deployment must use a replica set. Configure Razorpay's webhook URL as `/api/v1/subscription/webhook` and set the separate `RAZORPAY_WEBHOOK_SECRET` in `.env` to the webhook secret configured in Razorpay.

For the full endpoint list — paths, parameters, request/response bodies — see [`openapi.yaml`](./openapi.yaml).

## Project structure

```
src/
├── app.ts / server.ts       # Express app + server bootstrap
├── configs/                 # app config, Redis init
├── constants.ts             # rate-limit windows, bcrypt salt rounds, Redis prefixes
├── controllers/             # General controllers (dashboard, etc.)
├── libs/                    # Shared libs (Zod schemas, BullMQ, Cloudinary, Twilio)
├── middlewares/             # Auth, token, error-handler, rate limiting, validation, metrics
├── modules/
│   ├── auth/                # Auth controllers, models, utils, routes
│   ├── clientauth/          # Client-facing auth for API-key consumers
│   ├── metrics/             # Raw events, rollups, aggregation workers
│   └── siteadmin/           # Admin/audit/metrics controllers
├── routes/                  # Route definitions
├── scripts/                 # Seed & admin scripts
├── services/                # Twilio, Redis OTP, Nodemailer
└── types/                   # MongoDB model & errors TypeScript types
```

## Contributing

1. Update the spec in `openapi.yaml` whenever you change routes.
2. Run `npm run typecheck` and `npm run lint` before opening a PR.