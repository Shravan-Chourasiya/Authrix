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
| `npm test`              | Run backend regression tests                    |
| `npm run clear`         | Reset the database (`dbresetScript.ts`)        |
| `npm run seed:admin`    | Seed an admin user                             |
| `npm run test:metrics`  | Exercise the metrics pipeline                  |
| `npm run test:bhash`    | bcrypt sanity check                            |
| `npm run demo:client-auth` | Run the interactive end-user auth demo      |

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

`x-api-key` values use the `tk_<env>_<publicId>_<secret>` format. Authrix stores the public ID and an HMAC-SHA-256 of the high-entropy secret, keyed by `API_KEY_PEPPER`; the complete key is shown only when created. Requests are looked up by public ID and checked with a constant-time comparison. Keys carry scopes and an optional allowed-IP whitelist.

## Security model

Client end-user access tokens are short-lived (15 minutes) JWTs scoped to a tenant and session. Opaque refresh tokens are stored as SHA-256 hashes, rotated on use, and reuse of a previous token revokes that token family. Passwords and OTPs are bcrypt-hashed; a successful OTP is consumed once. Five failed OTP checks trigger an atomic Redis lockout for 15 minutes. Redis-backed route limits add further controls, including client login (8 failed attempts per 10 minutes per API key and email), OTP generation (3 per 10 minutes), OTP verification (5 failed attempts per 10 minutes), and general client API traffic (200 requests per 15 minutes per API key).

TOTP secrets and tenant-provided PostgreSQL URLs are encrypted with AES-256-GCM using `TOTP_ENC_KEY`. API-key secrets use HMAC-SHA-256 with `API_KEY_PEPPER`; passwords and OTPs use bcrypt; refresh-token values are stored as SHA-256 hashes. Do not commit real values for these keys, share them, or reuse the sample placeholders.

Configured TTLs are 24 hours for raw API request metrics, 72 hours for 5-minute rollups, 7 days for hourly rollups, and 180 days for daily rollups. MongoDB applies TTL cleanup asynchronously. Stored event IP addresses are truncated to IPv4 `/24` or IPv6 `/48`; raw request user-agent strings are limited to 200 characters.

These controls reduce risks such as password guessing, stolen refresh-token replay, cross-tenant token use, and API-key database disclosure. They do not protect accounts after application secrets or a live API key are compromised, replace backups and monitoring, or guarantee that every vulnerability has been found. Authrix has not had an independent third-party security audit. Tenant database changes do not migrate existing records automatically; migrate data deliberately before switching stores.

### Run the client-auth demo

Use a fresh email address, a tenant API key, and a test tenant whose API key is permitted to call client-auth endpoints. Copy `.env.example` to `.env`, replace only the local demo placeholders with your own test values, and keep `.env` out of version control and logs. Start the backend, then run:

```bash
npm run demo:client-auth
```

The script registers the end user, prompts for the OTP delivered by email, verifies the email, logs in, verifies the access token, rotates the refresh token, and logs out. It reads credentials from environment variables and does not print tokens or key values. Use an account you can safely remove; registration/verification may update an existing unverified account with the same email.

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