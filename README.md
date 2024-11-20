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

## Deploy

### Deployment pattern (recommended: same-origin proxy)

To avoid third-party cookie blocking in Safari and Chrome, deploy using **Option 1: same-origin proxy**. The frontend and backend appear on the same domain, with the frontend host proxying `/api/*` requests to the backend.

**Example:**
- Frontend: `https://app.yourdomain.com`
- Backend: `https://api-internal.yourdomain.com`
- Frontend proxy config: `/api/*` → backend

This makes all cookies first-party, allows `SameSite=Lax`, and eliminates CORS issues.

### Backend deployment

**Root directory:** `Backend/`

**Build command:**
```sh
npm ci && npm run build
```

**Start command:**
```sh
npm start
```

**Environment variables (required):**
```
NODE_ENV=production
PORT=3000
BASE_URL=https://your-backend-domain.com
API_BASE_URL=https://your-backend-domain.com/api
APP_NAME=Authrix

# CORS: include your frontend domain (the one users see)
ALLOWED_ORIGINS=https://app.yourdomain.com

# Databases
MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net
DB_NAME=authrix
CLIENT_MONGO_DB_URI=mongodb+srv://user:pass@cluster.mongodb.net
CLIENT_DB_NAME=authrix_clients
REDIS_HOST=your-redis-host.com
REDIS_PORT=6379
REDIS_PASSWORD=your-redis-password

# JWT Secrets (generate with: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))")
REFRESH_TOKEN_JWT_SECRET=<64+ hex chars>
ACCESS_TOKEN_JWT_SECRET=<64+ hex chars>
CLIENT_JWT_SECRET=<64+ hex chars>
TEMPORARY_JWT_SECRET=<64+ hex chars>

# API Key Pepper (minimum 32 characters)
API_KEY_PEPPER=<32+ hex chars>

# Email (Gmail OAuth2)
GMAIL_USER_EMAIL=your-email@gmail.com
GMAIL_CLIENT_ID=your-client-id.apps.googleusercontent.com
GMAIL_CLIENT_SECRET=your-client-secret
GMAIL_REFRESH_TOKEN=your-refresh-token

# SMS (Twilio, optional)
TWILIO_ACCOUNT_SID=your-twilio-sid
TWILIO_AUTH_TOKEN=your-twilio-token
TWILIO_PHONE_NUMBER=+1234567890

# OTP & TOTP
OTP_SALT=your-otp-salt
TOTP_ENC_KEY=<32 bytes hex>

# File uploads (Cloudinary)
CLOUDINARY_URL=cloudinary://api_key:api_secret@cloud_name

# Payments (Razorpay)
RAZORPAY_KEY_ID=rzp_live_your_key_id
RAZORPAY_KEY_SECRET=your_key_secret
RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
```

**Important:**
- Use HTTPS only in production (`NODE_ENV=production` enforces `Secure` cookies)
- MongoDB replica set required for payment transactions (Razorpay webhook uses sessions)
- Never expose JWT secrets, API_KEY_PEPPER, or other sensitive values

### Frontend deployment

**Root directory:** `Frontend/`

**Build command:**
```sh
npm ci && npm run build
```

**Output directory:** `dist/`

**Environment variables (required):**
```
# Production (same-origin proxy): leave empty or set to "/"
VITE_SERVER_URL=

# Or if using different origin (not recommended):
# VITE_SERVER_URL=https://api.yourdomain.com

VITE_OTP_RESEND_COOLDOWN_SECONDS=60
VITE_OTP_DAILY_LIMIT=10
VITE_RAZORPAY_KEY_ID=rzp_live_your_key_id
```

**Proxy configuration (Vercel example):**

Create `Frontend/vercel.json`:
```json
{
  "rewrites": [
    {
      "source": "/api/:path*",
      "destination": "https://your-backend-domain.com/api/:path*"
    }
  ]
}
```

For Netlify, use `_redirects` file:
```
/api/*  https://your-backend-domain.com/api/:splat  200!
```

For nginx:
```nginx
location /api/ {
    proxy_pass https://your-backend-domain.com/api/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
}
```

### Cookie behavior

- **Local development:** Backend on `localhost:3000`, frontend on `localhost:5173` with direct connection. Cookies work because both are `localhost`.
- **Production:** Frontend proxies `/api/*` to backend → same origin → cookies are first-party → `SameSite=Lax` prevents CSRF without blocking legitimate requests.

### Health checks

Backend exposes:
- `GET /` → `{message: "API is running!"}`
- `GET /health` → Health check endpoint (if implemented)

Frontend serves a static build; any route returns `index.html` for client-side routing.

### Post-deployment verification

1. Open frontend in browser with DevTools Network tab
2. Sign in with a test account
3. Verify cookies are set with `SameSite=Lax`, `HttpOnly`, `Secure`
4. Verify subsequent API requests include cookies
5. Test on Safari and Chrome to ensure cookies persist across page reloads

---

## Local development

**Backend:**
```sh
cd Backend
cp .env.example .env
# Edit .env with local credentials
npm ci
npm run dev
```

**Frontend:**
```sh
cd Frontend
cp .env.example .env
# Edit .env: set VITE_SERVER_URL=http://localhost:3000
npm ci
npm run dev
```

**Testing:**
```sh
cd Backend
npm test  # 111 tests including cookie options
npm run lint
npm run typecheck
```

```sh
cd Frontend
npm run build
npm run lint
```

---

## Project structure

```
├── Backend/
│   ├── src/
│   │   ├── configs/         # App config, CORS, database init
│   │   ├── middlewares/     # CSRF, auth, rate limiting
│   │   ├── modules/         # Feature modules (auth, subscriptions, etc.)
│   │   ├── routes/          # Express route definitions
│   │   ├── services/        # Email, SMS, Redis OTP
│   │   ├── utils/           # Cookie options, helpers
│   │   └── types/           # TypeScript types
│   ├── migrations/          # Database migrations
│   ├── tests/               # Test files (*.phase*.test.ts)
│   └── server.ts            # Entry point
│
└── Frontend/
    ├── src/
    │   ├── api/             # Typed API client functions
    │   ├── components/      # Reusable React components
    │   ├── contexts/        # React contexts (Auth, etc.)
    │   ├── hooks/           # Custom React hooks
    │   ├── lib/             # Axios instance, utilities
    │   ├── pages/           # Page components
    │   └── constants.ts     # App-wide constants
    └── vercel.json          # Proxy config for Vercel
```

---

## Security notes

- All cookies are `HttpOnly` (not accessible from JavaScript)
- `Secure` flag enforced in production (HTTPS only)
- `SameSite=Lax` prevents CSRF attacks while allowing login flows
- CSRF tokens on all mutations (POST/PATCH/DELETE)
- Rate limiting on auth endpoints
- Failed login lockouts with escalation (5/8/12 attempts)
- Two-factor authentication with TOTP and backup codes
- API keys use bcrypt hashing (cost 12) + pepper
- Session rotation on every refresh
- Token theft detection: reuse of old refresh token revokes session

---

## Requirements

- Node.js 20+ (for backend and frontend builds)
- MongoDB 4.4+ (replica set required for payment transactions)
- Redis 6.0+ (for OTP storage, rate limiting, session caching)
- PostgreSQL 12+ (optional, for tenant-dedicated databases)

---

## License

[Your license here]

---

## Support

For issues or questions, open an issue in the repository or contact [your support email].
