# Authrix

Authrix is an API-first authentication and access-management platform for applications. It provides account and end-user authentication, API key management, and a web dashboard for developers.

## What it includes

- Account registration, email verification, sign-in, session renewal, and optional two-factor authentication.
- API keys that application teams can create, scope, rotate, and revoke.
- A developer dashboard for managing keys, reviewing usage, and handling account and billing settings.
- Backend support for client authentication, subscriptions, payment verification, and service metrics.

## How it works

The `Frontend/` application is a React and TypeScript web interface built with Vite. It communicates with the `Backend/` Node.js, TypeScript, and Express API, whose routes are served under `/api/v1`. The backend uses MongoDB and Redis; PostgreSQL can also be configured for tenant data. Email, payment, and other integrations require their corresponding credentials.

## Run locally

Install a current Node.js release with npm, and make the required database and Redis services available.

### Backend

Copy `Backend/.env.example` to `Backend/.env` and configure the required values for your environment. From the repository root:

```sh
cd Backend
npm ci
npm run dev
```

The example configuration uses port `3000`.

### Frontend

Create `Frontend/.env` with the frontend settings: `VITE_PORT`, `VITE_SERVER_URL`, `VITE_OTP_RESEND_COOLDOWN_SECONDS`, `VITE_OTP_DAILY_LIMIT`, and `VITE_RAZORPAY_KEY_ID`. Set `VITE_SERVER_URL` to the backend origin, such as `http://localhost:3000`. In a second terminal:

```sh
cd Frontend
npm ci
npm run dev
```

Vite prints the local frontend URL when it starts.

## Useful commands

Run commands from the corresponding app directory:

| App | Command | Purpose |
| --- | --- | --- |
| Backend | `npm run build` | Compile TypeScript |
| Backend | `npm run typecheck` | Check types without emitting files |
| Backend | `npm test` | Run backend tests |
| Frontend | `npm run build` | Type-check and build for production |
| Frontend | `npm run lint` | Run ESLint |

Never commit real credentials. Keep local `.env` files private and use test credentials for development.

**Word count: 333**
