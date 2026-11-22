import { useMemo, useState } from 'react';
import {
  Search,
  Copy,
  Check,
  BookOpen,
  KeyRound,
  Layers,
  ShieldCheck,
  Activity,
  CreditCard,
  Zap,
} from 'lucide-react';
import { API_ENDPOINTS } from '@/constants';
import { FadeIn } from '@/components/motion/FadeIn';
import { Aurora } from '@/components/marketing/Aurora';
import { ContentBlocks } from '@/components/content/ContentBlocks';
import type { ContentBlock } from '@/content/blog';

const { AUTH, APIKEY, STATS, SUBSCRIPTION, USER } = API_ENDPOINTS;

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface EndpointItem {
  label: string;
  method: HttpMethod;
  path: string;
  description: string;
}

interface DocSection {
  id: string;
  title: string;
  icon: typeof BookOpen;
  summary: string;
  blocks?: ContentBlock[];
  endpoints?: EndpointItem[];
}

const sections: DocSection[] = [
  {
    id: 'introduction',
    title: 'Introduction',
    icon: BookOpen,
    summary:
      'How requests are authenticated, what a response looks like, and which status codes the API returns.',
    blocks: [
      {
        type: 'paragraph',
        text: 'Authrix is an authentication and API-access platform. Every endpoint below is served by the Express API under `/api/v1`, so these paths are the contract your integration codes against — there is no separate SDK in front of them.',
      },
      {
        type: 'paragraph',
        text: 'There are two kinds of caller. The dashboard and account flows authenticate with session cookies that the API sets: `acToken` (10-minute access token) and `rfToken` (7-day refresh token), both HttpOnly, Secure and SameSite=Strict. Everything under `/api/v1/client/*` authenticates with an API key sent in the `x-api-key` header instead.',
      },
      { type: 'heading', text: 'Response envelope' },
      {
        type: 'paragraph',
        text: 'Handlers answer with a standard envelope. `data` is `null` on errors and carries the payload on success:',
      },
      {
        type: 'code',
        language: 'json',
        code: `{\n  "success": true,\n  "message": "API keys fetched successfully",\n  "data": [ /* … */ ]\n}`,
      },
      {
        type: 'paragraph',
        text: 'Token failures add a machine-readable code and a re-authentication hint, which the dashboard uses to decide whether to refresh the session or send you back to the login screen:',
      },
      {
        type: 'code',
        language: 'json',
        code: `{\n  "success": false,\n  "message": "Session not found or revoked",\n  "error": "SessionNotFound",\n  "requiresReAuth": true\n}`,
      },
      { type: 'heading', text: 'Status codes' },
      {
        type: 'table',
        headers: ['Status', 'Meaning', 'Typical cause'],
        rows: [
          ['200 / 201', 'Success', 'Read succeeded, or a key/account was created'],
          ['400', 'Bad request', 'Missing or invalid body, `from` not before `to`'],
          ['401', 'Unauthenticated', 'No cookie, expired token, missing or invalid API key'],
          ['403', 'Forbidden', 'Insufficient scope, blocked IP, CSRF failure, expired subscription'],
          ['404', 'Not found', 'Unknown user, key id, order or subscription'],
          ['409', 'Conflict', 'Email or order already exists'],
          ['422', 'Unprocessable', 'Identity could not be re-validated mid-flow'],
          ['429', 'Rate limited', 'A limiter window was exceeded'],
          ['503', 'Unavailable', 'Outbound mail for an OTP failed'],
        ],
      },
      {
        type: 'callout',
        tone: 'info',
        title: 'Everything here is enforced server-side',
        text: 'Scope, IP allow-list, CSRF, rate limits and lockouts are checked by middleware before a handler runs. Nothing in this reference relies on the dashboard behaving well.',
      },
    ],
  },
  {
    id: 'quick-start',
    title: 'Quick Start',
    icon: Zap,
    summary:
      'From an empty account to an authenticated API call with a scoped key.',
    blocks: [
      {
        type: 'list',
        ordered: true,
        items: [
          'Register with `POST /api/v1/auth/register`. The account starts unverified.',
          'Confirm the e-mail with the 6-digit OTP: `POST /api/v1/auth/otp/verify?purpose=ve-em-or`.',
          'Log in with `POST /api/v1/auth/login`. If 2FA is enabled you get `twoFARequired: true` and must finish with `POST /api/v1/auth/account/2fa/verify`.',
          'Create a key with `POST /api/v1/api-keys/`. The plaintext key is returned in this response and never again.',
          'Call the client API with that key in `x-api-key`.',
        ],
      },
      {
        type: 'code',
        language: 'bash',
        code: `curl -X POST https://your-host/api/v1/api-keys/ \\\n  -H "Content-Type: application/json" \\\n  --cookie "acToken=<access token>" \\\n  -d '{\n    "name": "billing-worker-prod",\n    "description": "Reads plan data for the nightly billing job",\n    "env": "production",\n    "scopes": ["read"],\n    "allowedIPs": ["203.0.113.24"]\n  }'`,
      },
      {
        type: 'paragraph',
        text: 'The response contains `apiKey` (the plaintext, shown once), `apiKeyId`, `apiKeyPrefix` and `apiKeyCreatorId`. Store the plaintext in a secret manager immediately — only a bcrypt hash is persisted, so it cannot be recovered:',
      },
      {
        type: 'code',
        language: 'bash',
        code: `curl https://your-host/api/v1/client/auth/me \\\n  -H "x-api-key: tk_production_9f2c…"`,
      },
      {
        type: 'callout',
        tone: 'warning',
        title: 'Lost keys are rotated, not recovered',
        text: 'Because only the hash is stored, an administrator cannot read a key back either. Create a replacement, cut traffic over, then delete the old one.',
      },
    ],
  },
  {
    id: 'authentication',
    title: 'Authentication',
    icon: ShieldCheck,
    summary:
      'Login, two-factor, account changes, password reset and the deletion grace period.',
    blocks: [
      {
        type: 'paragraph',
        text: '`POST /api/v1/auth/login` takes an e-mail and password and, on success, sets the `acToken` and `rfToken` cookies along with a `devid` device identifier. Nothing about the session is returned in the body.',
      },
      {
        type: 'code',
        language: 'json',
        code: `POST /api/v1/auth/login\n{ "email": "dev@example.com", "password": "…" }`,
      },
      {
        type: 'list',
        items: [
          'An `acToken` is already present → `400`. Log out of the current session before starting another.',
          'No account for the e-mail → `404`.',
          'Wrong password → `403`, and the failed-login counter is incremented.',
          'Unverified e-mail → `403`, and a fresh verification OTP is sent.',
          'Account inside its deletion grace period → `403` until it is recovered.',
        ],
      },
      { type: 'heading', text: 'Two-factor authentication' },
      {
        type: 'paragraph',
        text: 'When `is2FAEnabled` is set, a correct password does not create a session. The API returns `{ "success": true, "twoFARequired": true }` and a `tempToken` cookie valid for ten minutes; the login is only completed by `POST /auth/account/2fa/verify` with the current 6-digit TOTP. Setup is three calls: `enable` stores a pending secret and returns the QR data, `confirm` proves the authenticator works and activates it, `disable` removes it.',
      },
      { type: 'heading', text: 'Changing account details' },
      {
        type: 'paragraph',
        text: '`PATCH /api/v1/auth/account` re-checks your password before changing anything, and the field determines what happens next: `username` is written immediately, while `email` and `password` are staged behind an OTP sent to the current address (`ve-em-cu` and `re-pa` respectively).',
      },
      {
        type: 'code',
        language: 'json',
        code: `PATCH /api/v1/auth/account\n{\n  "fieldToUpdate": "email",\n  "newValue": "new@example.com",\n  "password": "current-password"\n}`,
      },
      {
        type: 'paragraph',
        text: 'Profile data — display name, bio and avatar — goes through `PATCH /auth/account/profile` as `multipart/form-data`. The avatar field is `avatar`, capped at 5 MB and restricted to JPEG, PNG and WebP.',
      },
      { type: 'heading', text: 'Forgot password' },
      {
        type: 'list',
        ordered: true,
        items: [
          '`POST /auth/password/forgot` with the e-mail sends an OTP with purpose `fr-pa`.',
          '`POST /auth/otp/verify?purpose=fr-pa` confirms the code.',
          '`POST /auth/password/forgot/reset` takes `{ userId, userEmail, newPassword }`; the new password must differ from the current one.',
          '`POST /auth/password/forgot/login` issues a session without a second login round-trip.',
        ],
      },
      { type: 'heading', text: 'Deleting an account' },
      {
        type: 'paragraph',
        text: '`DELETE /api/v1/auth/account` requires both a valid access token and a session that is still active (the strict handler), plus the account password. Deletion is soft: the account is marked deleted and becomes recoverable for 30 days via `PATCH /auth/account/recover`. API keys are revoked with the account.',
      },
      {
        type: 'paragraph',
        text: 'Phone numbers are attached in two steps — `POST /auth/account/phone` stores the number, `POST /auth/account/phone/verify` proves it with the received code.',
      },
    ],
    endpoints: [
      {
        label: 'Register',
        method: 'POST',
        path: AUTH.REGISTER,
        description: 'Create an account. The e-mail starts unverified.',
      },
      {
        label: 'Login',
        method: 'POST',
        path: AUTH.LOGIN,
        description: 'Start a session, or return twoFARequired for 2FA accounts.',
      },
      {
        label: 'Logout',
        method: 'POST',
        path: AUTH.LOGOUT,
        description: 'Revoke the current session and clear its cookies.',
      },
      {
        label: 'Refresh token',
        method: 'POST',
        path: AUTH.TOKEN_REFRESH,
        description: 'Rotate the refresh token and issue a new access token.',
      },
      {
        label: 'Read account',
        method: 'GET',
        path: AUTH.ACCOUNT,
        description: 'Return the signed-in account record.',
      },
      {
        label: 'Update account field',
        method: 'PATCH',
        path: AUTH.ACCOUNT,
        description: 'Change username, e-mail or password; password required.',
      },
      {
        label: 'Delete account',
        method: 'DELETE',
        path: AUTH.ACCOUNT,
        description: 'Soft-delete the account; recoverable for 30 days.',
      },
      {
        label: 'Recover account',
        method: 'PATCH',
        path: AUTH.ACCOUNT_RECOVER,
        description: 'Restore an account inside its deletion grace period.',
      },
      {
        label: 'Update profile',
        method: 'PATCH',
        path: AUTH.PROFILE_UPDATE,
        description: 'Multipart update of name, bio and avatar.',
      },
      {
        label: 'Enable 2FA',
        method: 'POST',
        path: AUTH.TWO_FA_ENABLE,
        description: 'Generate a pending TOTP secret and its QR data.',
      },
      {
        label: 'Confirm 2FA',
        method: 'POST',
        path: AUTH.TWO_FA_CONFIRM,
        description: 'Activate the pending secret with a valid TOTP token.',
      },
      {
        label: 'Verify 2FA',
        method: 'POST',
        path: AUTH.TWO_FA_VERIFY,
        description: 'Complete a login that returned twoFARequired.',
      },
      {
        label: 'Disable 2FA',
        method: 'POST',
        path: AUTH.TWO_FA_DISABLE,
        description: 'Remove two-factor from the account.',
      },
      {
        label: 'Set phone',
        method: 'POST',
        path: AUTH.PHONE_SET,
        description: 'Attach a phone number, pending verification.',
      },
      {
        label: 'Verify phone',
        method: 'POST',
        path: AUTH.PHONE_VERIFY,
        description: 'Confirm the phone number with its code.',
      },
      {
        label: 'Forgot password',
        method: 'POST',
        path: AUTH.FORGOT_PASSWORD,
        description: 'Send a reset OTP to the account e-mail.',
      },
      {
        label: 'Reset password',
        method: 'POST',
        path: AUTH.RESET_PASSWORD,
        description: 'Set a new password for a verified reset.',
      },
      {
        label: 'Login after reset',
        method: 'POST',
        path: AUTH.LOGIN_AFTER_RESET,
        description: 'Issue a session straight after a password reset.',
      },
    ],
  },
  {
    id: 'api-keys',
    title: 'API Keys',
    icon: KeyRound,
    summary:
      'Key format, creation rules, scopes, IP allow-lists, plan caps and what is stored.',
    blocks: [
      {
        type: 'paragraph',
        text: 'A key is created with `POST /api/v1/api-keys/` and looks like `tk_<env>_<32 hex characters>`. The `env` segment echoes the environment you asked for (`production`, `development` or `test`), and the whole plaintext value is returned exactly once.',
      },
      {
        type: 'code',
        language: 'json',
        code: `{\n  "name": "billing-worker-prod",\n  "description": "Reads plan data for the nightly billing job",\n  "env": "production",\n  "scopes": ["read"],\n  "allowedIPs": ["203.0.113.24", "203.0.113.25"]\n}`,
      },
      { type: 'heading', text: 'Field rules' },
      {
        type: 'table',
        headers: ['Field', 'Rule'],
        rows: [
          ['name', 'Required, 5–50 characters'],
          ['description', 'Optional, 10–300 characters'],
          ['env', '`production` | `development` | `test`'],
          ['scopes', 'At least one of `read`, `write`, `delete`, `admin`'],
          ['allowedIPs', 'Optional; defaults to `["0.0.0.0"]`, which means any address'],
        ],
      },
      {
        type: 'paragraph',
        text: 'Before a key is written the server checks that you have a live subscription, that you are verified and active, and that you have not hit your plan cap. A missing or expired subscription returns `403`; an exceeded cap returns `400`.',
      },
      {
        type: 'table',
        headers: ['Plan', 'Maximum active keys'],
        rows: [
          ['Free', '5'],
          ['Basic', '10'],
          ['Pro', '25'],
        ],
      },
      { type: 'heading', text: 'What is stored' },
      {
        type: 'list',
        items: [
          '`keyHash` — a bcrypt hash at cost 12, marked `select: false`, so it is never returned by an ordinary query.',
          '`keyPrefix` — the first 8 characters, used to find the candidate record before the hash is compared.',
          '`keyHint` — the last 4 characters, so a human can match a key to a record.',
          '`expiresAt` — inherited from your subscription expiry date; the key cannot outlive the plan.',
          '`keyStatus` — `active`, `revoked`, `expired` or `blacklisted`.',
        ],
      },
      { type: 'heading', text: 'Scopes map to HTTP methods' },
      {
        type: 'table',
        headers: ['Scope', 'Methods allowed'],
        rows: [
          ['read', 'GET, HEAD, OPTIONS'],
          ['write', 'POST, PUT, PATCH'],
          ['delete', 'DELETE'],
          ['admin', 'Every method'],
        ],
      },
      {
        type: 'paragraph',
        text: 'A request passes the scope check when at least one scope on the key allows its method, so `["read", "write"]` can create and list resources but never delete them.',
      },
      { type: 'heading', text: 'IP allow-lists' },
      {
        type: 'paragraph',
        text: 'An empty list, or a single `0.0.0.0` entry, allows any address. Any other list is matched against the resolved client IP, with IPv4-mapped IPv6 normalised first (`::ffff:1.2.3.4` is compared as `1.2.3.4`). A mismatch is a `403` and is recorded as a security event.',
      },
      { type: 'heading', text: 'Updating and deleting' },
      {
        type: 'paragraph',
        text: '`PATCH /api/v1/api-keys/:keyId` accepts any subset of `name`, `description`, `scopes`, `allowedIPs` and `keyStatus` (`active` or `inactive`); an empty object is rejected. `DELETE /api/v1/api-keys/:keyId` removes the key and decrements your key count. Both are scoped to your own user id, so another account\'s key id returns `404`.',
      },
      {
        type: 'callout',
        tone: 'info',
        title: 'Owner-side revocation is not exposed',
        text: 'Owners can delete a key but not mark it revoked. Revocation, blacklisting, rotation and restoration are site-administrator actions under `/api/v1/site-admin/api-keys/:keyId/*`.',
      },
    ],
    endpoints: [
      {
        label: 'Create key',
        method: 'POST',
        path: APIKEY.CREATE,
        description: 'Create a key; the plaintext is returned once.',
      },
      {
        label: 'List keys',
        method: 'GET',
        path: APIKEY.LIST,
        description: 'All keys you own, newest first, without hashes.',
      },
      {
        label: 'Update key',
        method: 'PATCH',
        path: APIKEY.update(':keyId'),
        description: 'Rename, re-scope or change the IP allow-list.',
      },
      {
        label: 'Delete key',
        method: 'DELETE',
        path: APIKEY.remove(':keyId'),
        description: 'Permanently remove a key you own.',
      },
    ],
  },
  {
    id: 'sessions',
    title: 'Sessions',
    icon: Layers,
    summary:
      'Cookie lifetimes, refresh rotation, theft detection, CSRF and the concurrent-session cap.',
    blocks: [
      {
        type: 'paragraph',
        text: 'A session is a database record plus two signed cookies. The access token is deliberately short-lived because the refresh token — not the access token — is what proves the session still exists.',
      },
      {
        type: 'table',
        headers: ['Cookie', 'Lifetime', 'Contents'],
        rows: [
          ['acToken', '10 minutes', 'User id and session id'],
          ['rfToken', '7 days', 'User id, device id and token family'],
          ['devid', '10 minutes', 'Device identifier used by the profile-update limiter'],
          ['tempToken', '10 minutes', 'Only set when a login is waiting on a 2FA code'],
        ],
      },
      {
        type: 'paragraph',
        text: 'All four are HttpOnly, Secure and SameSite=Strict, so they are never readable from JavaScript and are not sent on cross-site requests.',
      },
      { type: 'heading', text: 'Refresh rotation and theft detection' },
      {
        type: 'paragraph',
        text: '`POST /auth/token/refresh` verifies the refresh JWT signature, loads the session by user, device and token family, then bcrypt-compares the presented token against the stored hash. A valid call rotates both tokens. If the token family in the JWT does not match the stored session, the API treats it as a stolen token and revokes every session for that user with the code `TokenTheftDetected` — lose one, lose all.',
      },
      { type: 'heading', text: 'CSRF protection' },
      {
        type: 'paragraph',
        text: 'Every `POST`, `PUT`, `PATCH` and `DELETE` that carries a session cookie must also send the session\'s CSRF token in the `x-csrf-token` header. Values are compared in constant time. A missing header is `403` with `CsrfMissing`; a wrong value is `403` with `CsrfInvalid`. API-key calls are unaffected, since they carry no session cookie.',
      },
      {
        type: 'code',
        language: 'bash',
        code: `curl -X PATCH https://your-host/api/v1/auth/account \\\n  -H "Content-Type: application/json" \\\n  -H "x-csrf-token: <session csrf token>" \\\n  --cookie "acToken=<access token>" \\\n  -d '{"fieldToUpdate":"username","newValue":"new-handle","password":"…"}'`,
      },
      { type: 'heading', text: 'Concurrent sessions and strict operations' },
      {
        type: 'paragraph',
        text: 'Each user may hold up to 5 active sessions; older ones are revoked rather than silently ignored. Sensitive operations — deleting the account or recovering it — use the strict handler, which requires both a valid access token and a session that is still active, so a revoked session cannot perform them even with an unexpired access token.',
      },
    ],
    endpoints: [
      {
        label: 'Refresh session',
        method: 'POST',
        path: AUTH.TOKEN_REFRESH,
        description: 'Rotate the refresh token; theft revokes every session.',
      },
      {
        label: 'Logout',
        method: 'POST',
        path: AUTH.LOGOUT,
        description: 'Revoke the session server-side, then clear the cookies.',
      },
      {
        label: 'Session presence',
        method: 'GET',
        path: USER.IS_USER,
        description: 'Confirm the current cookies belong to a live user.',
      },
    ],
  },
  {
    id: 'otp',
    title: 'OTP',
    icon: ShieldCheck,
    summary: 'Six-digit codes, ten-minute expiry, and the purpose codes each flow uses.',
    blocks: [
      {
        type: 'paragraph',
        text: 'One-time codes are six digits, expire after 10 minutes, and are always scoped to a purpose. Both the verify and resend routes require that purpose as a query parameter, so a code minted for a password reset cannot be replayed to verify an e-mail change.',
      },
      {
        type: 'table',
        headers: ['Purpose', 'Code', 'Used for'],
        rows: [
          ['Verify e-mail on register', 've-em-or', 'Activating a new account'],
          ['Verify current e-mail', 've-em-cu', 'Confirming an e-mail change'],
          ['Verify new e-mail', 've-em-up', 'Completing the new address'],
          ['Reset password', 're-pa', 'Applying a staged password change'],
          ['Forgot password', 'fr-pa', 'Starting a reset from the login screen'],
          ['Account recovery', 'ac-re', 'Restoring a soft-deleted account'],
        ],
      },
      {
        type: 'code',
        language: 'json',
        code: `POST /api/v1/auth/otp/verify?purpose=ve-em-or\n{ "email": "dev@example.com", "totp": "418902" }`,
      },
      {
        type: 'paragraph',
        text: '`POST /auth/otp/resend` issues a new code for the same purpose and invalidates the previous one. Both routes are limited per e-mail address, and failed verify attempts count against you — successful ones do not.',
      },
      {
        type: 'callout',
        tone: 'warning',
        title: 'Mail delivery is part of the request path',
        text: 'If the outbound mail provider is unavailable, the OTP call answers `503` and no code is stored. Retry later rather than resubmitting blindly, since each attempt is rate limited.',
      },
    ],
    endpoints: [
      {
        label: 'Verify OTP',
        method: 'POST',
        path: AUTH.VERIFY_OTP,
        description: 'Verify a 6-digit code; purpose is required.',
      },
      {
        label: 'Resend OTP',
        method: 'POST',
        path: AUTH.RESEND_OTP,
        description: 'Issue a new code for the same purpose.',
      },
    ],
  },
  {
    id: 'security',
    title: 'Security',
    icon: ShieldCheck,
    summary:
      'Hashing, lockout escalation, profile limits, roles and what gets recorded.',
    blocks: [
      { type: 'heading', text: 'Hashing' },
      {
        type: 'paragraph',
        text: 'Passwords, refresh tokens and API keys are all bcrypt-hashed at cost 12. Nothing reversible is stored for any of them, which is why a key or a session can only be replaced, never read back.',
      },
      { type: 'heading', text: 'Failed-login lockouts' },
      {
        type: 'table',
        headers: ['Consecutive failures', 'Effect'],
        rows: [
          ['5', 'Account locked for 15 minutes'],
          ['8', 'Lock extended to 1 hour'],
          ['12', 'Lock extended to 24 hours and the account is suspended'],
        ],
      },
      {
        type: 'paragraph',
        text: 'Unverified, deleted and locked accounts all fail at login before a session is created, and each failure is counted.',
      },
      { type: 'heading', text: 'Profile limits' },
      {
        type: 'table',
        headers: ['Field', 'Limit'],
        rows: [
          ['Username', '3–40 characters, starting with a letter'],
          ['Password', 'At least 8 characters'],
          ['Bio', '500 characters'],
          ['Display name', '50 characters'],
          ['Avatar', '5 MB, JPEG / PNG / WebP'],
        ],
      },
      { type: 'heading', text: 'What is recorded' },
      {
        type: 'list',
        items: [
          'Every API request, with the credential it resolved and its outcome, for per-key metrics.',
          'Authentication failures that never resolved an identity — including missing, invalid and revoked keys — as security events.',
          'Administrator actions, in an audit log readable only through the site-admin API.',
        ],
      },
      { type: 'heading', text: 'Roles' },
      {
        type: 'paragraph',
        text: 'Accounts carry a role with an explicit rank: `user` (0), `developer` (1), `moderator` (2) and `admin` (3). Role changes go through `POST /api/v1/site-admin/users/assign-role` and are audit-logged; the dashboard only surfaces the admin surfaces when the role list contains `admin`.',
      },
    ],
  },
  {
    id: 'rate-limiting',
    title: 'Rate Limiting',
    icon: Activity,
    summary:
      'Every limiter, its window, and what the key is derived from.',
    blocks: [
      {
        type: 'paragraph',
        text: 'Limiters are Redis-backed and shared across instances, so a limit holds no matter which node answers. Responses carry draft-7 `RateLimit-*` headers, and an exceeded limit returns `429` with the wait time in both the body and `Retry-After`.',
      },
      {
        type: 'code',
        language: 'json',
        code: `HTTP/1.1 429 Too Many Requests\nRetry-After: 412\n\n{\n  "success": false,\n  "error": "Too many requests",\n  "message": "You have exceeded the rate limit. Please try again later.",\n  "retryAfter": 412\n}`,
      },
      {
        type: 'table',
        headers: ['Scope', 'Limit', 'Window', 'Keyed by'],
        rows: [
          ['General API', '100', '15 minutes', 'User id, else IP'],
          ['Login / register', '10', '10 minutes', 'E-mail hash, else IP (successes not counted)'],
          ['OTP generation', '5', '10 minutes', 'E-mail hash, else IP'],
          ['OTP verification', '5', '10 minutes', 'E-mail hash, else IP (successes not counted)'],
          ['Profile update', '1', '2 minutes', 'Device id (failures not counted)'],
          ['Key creation', '100', '5 minutes', 'Access token'],
          ['Key list / delete', '500', '10 minutes', 'Access token'],
          ['Key update', '50', '10 minutes', 'Access token'],
          ['Client API (API key)', '50', '10 minutes', 'The `x-api-key` value'],
        ],
      },
      {
        type: 'paragraph',
        text: 'Where a limiter says successes are not counted, only failed attempts consume the quota — so a working integration never locks itself out by being busy. The e-mail and token values used as Redis keys are hashed first, so credentials never appear in the rate-limit store.',
      },
      {
        type: 'callout',
        tone: 'info',
        title: 'Handle 429 as a first-class state',
        text: 'Read `Retry-After` and back off deliberately. Retrying immediately on the same credential will keep the window full.',
      },
    ],
  },
  {
    id: 'metrics',
    title: 'Metrics',
    icon: Activity,
    summary:
      'The time range, tier selection, bucket shape and retention behind usage charts.',
    blocks: [
      {
        type: 'paragraph',
        text: 'Usage is read from `GET /api/v1/dashboard/api-keys` for all of your keys, or `/dashboard/api-keys/:keyId` for one. Both require the access token and both require an explicit range: `from` and `to` are mandatory ISO timestamps, and `from` must be before `to`.',
      },
      {
        type: 'code',
        language: 'bash',
        code: `curl "https://your-host/api/v1/dashboard/api-keys?from=2026-11-01T00:00:00Z&to=2026-11-08T00:00:00Z" \\\n  --cookie "acToken=<access token>"`,
      },
      { type: 'heading', text: 'Tier selection' },
      {
        type: 'paragraph',
        text: 'The server picks the finest rollup whose retention can cover the requested range, and returns which tier it used in the `tier` field:',
      },
      {
        type: 'table',
        headers: ['Requested range', 'Tier', 'Bucket width'],
        rows: [
          ['Up to 2 hours', '5m', '5 minutes'],
          ['Up to 2 days', '1h', '1 hour'],
          ['Longer than 2 days', '1d', '1 day'],
        ],
      },
      { type: 'heading', text: 'Bucket shape' },
      {
        type: 'paragraph',
        text: 'Each bucket covers one interval and carries `bucketStart`, `successCount`, `errorCount`, `successDurationSum`, `errorDurationSum`, `minDuration` and `maxDuration`. Durations are summed rather than averaged, so compute an average by dividing the relevant sum by its count.',
      },
      {
        type: 'code',
        language: 'json',
        code: `{\n  "success": true,\n  "message": "…",\n  "data": {\n    "tier": "1h",\n    "buckets": [\n      {\n        "bucketStart": "2026-11-01T00:00:00.000Z",\n        "successCount": 412,\n        "errorCount": 7,\n        "successDurationSum": 3894,\n        "errorDurationSum": 91,\n        "minDuration": 3,\n        "maxDuration": 44\n      }\n    ]\n  }\n}`,
      },
      {
        type: 'paragraph',
        text: 'Raw request events are retained for 24 hours, which is why short ranges are precise and long ranges come from rollups. Aggregation runs off the request path, so a lagging rollup never slows or fails an API call.',
      },
      {
        type: 'callout',
        tone: 'info',
        title: 'Two numbers that measure different populations',
        text: 'A burst of 401s never resolved a key, so it appears in security events rather than in per-key totals. Expect the current, still-open bucket to look incomplete.',
      },
    ],
    endpoints: [
      {
        label: 'All keys',
        method: 'GET',
        path: STATS.ALL_KEYS,
        description: 'Rollup buckets summed across every key you own.',
      },
      {
        label: 'Single key',
        method: 'GET',
        path: STATS.forKey(':keyId'),
        description: 'The same buckets, filtered to one key.',
      },
    ],
  },
  {
    id: 'subscriptions',
    title: 'Subscriptions',
    icon: CreditCard,
    summary: 'Plans, the Razorpay order/verify handshake, and how keys inherit expiry.',
    blocks: [
      {
        type: 'table',
        headers: ['Plan', 'Price', 'Term', 'Auto-renew', 'Max keys'],
        rows: [
          ['Free', '0', '12 months', 'No', '5'],
          ['Basic', '5', '12 months', 'Yes', '10'],
          ['Pro', '15', '12 months', 'Yes', '25'],
        ],
      },
      {
        type: 'paragraph',
        text: 'Plans are billed through Razorpay in INR for a 12-month term, and subscription maths uses 28-day months. A plan is bought in two steps: `POST /subscription/order` creates the gateway order, then `POST /subscription/order/verify` proves the payment before the account is upgraded.',
      },
      {
        type: 'code',
        language: 'json',
        code: `POST /api/v1/subscription/order/verify\n{\n  "razorpayOrderId": "order_XXXXXXXXXXXXXX",\n  "razorpayPaymentId": "pay_XXXXXXXXXXXXXX",\n  "razorpaySignature": "9f2c…64 hex characters"\n}`,
      },
      {
        type: 'paragraph',
        text: 'The verify handler validates each field\'s shape before trusting it (`order_` and `pay_` prefixes, a 64-character hex signature), recomputes the HMAC signature, finds the pending transaction on the subscription record and only then writes the new plan and expiry onto the account. A bad signature is `400`; an order or transaction that cannot be found is `404`.',
      },
      {
        type: 'paragraph',
        text: 'Auto-renewal is driven by `POST /api/v1/subscription/webhook`, which is signature-verified and unauthenticated by design — it answers `200` for a valid event and `401` when the signature is missing or wrong.',
      },
      {
        type: 'callout',
        tone: 'warning',
        title: 'Keys cannot outlive the plan',
        text: 'A key stores `expiresAt` copied from the subscription expiry at creation time. When the plan lapses, key creation returns `403` and expired keys fail authentication with `KEY_EXPIRED`.',
      },
    ],
    endpoints: [
      {
        label: 'Create order',
        method: 'POST',
        path: SUBSCRIPTION.BUY,
        description: 'Create a gateway order for the selected plan.',
      },
      {
        label: 'Verify payment',
        method: 'POST',
        path: SUBSCRIPTION.VERIFY_PAYMENT,
        description: 'Verify the signature and apply the plan to the account.',
      },
    ],
  },
  {
    id: 'user',
    title: 'User',
    icon: BookOpen,
    summary: 'Identity presence check and the public, unauthenticated endpoints.',
    blocks: [
      {
        type: 'paragraph',
        text: '`GET /api/v1/auth/me` answers whether the presented session belongs to a live user. It is the cheapest way for a client to decide between a signed-in and signed-out shell, because the payload already contains the account:',
      },
      {
        type: 'code',
        language: 'json',
        code: `{\n  "success": true,\n  "message": "User is authenticated",\n  "data": {\n    "isUser": true,\n    "user": { "_id": "…", "username": "…", "role": ["user"] }\n  }\n}`,
      },
      {
        type: 'paragraph',
        text: 'Two endpoints need no credentials at all: `GET /api/v1/health` reports service liveness for probes, and `POST /api/v1/contact` validates and delivers a contact form submission. Both are rate limited like every other route.',
      },
    ],
    endpoints: [
      {
        label: 'Is user',
        method: 'GET',
        path: USER.IS_USER,
        description: 'Resolve the session to a user record.',
      },
      {
        label: 'Username availability',
        method: 'GET',
        path: AUTH.CHECK_USERNAME,
        description: 'Check a username before submitting a change.',
      },
      {
        label: 'Health',
        method: 'GET',
        path: API_ENDPOINTS.GENERAL.HEALTH,
        description: 'Public liveness probe.',
      },
      {
        label: 'Contact',
        method: 'POST',
        path: API_ENDPOINTS.GENERAL.CONTACT,
        description: 'Public contact form delivery.',
      },
    ],
  },
];

/** Flattens a section into one lowercase string for the search box. */
function searchableText(section: DocSection): string {
  const parts: string[] = [section.title, section.summary];

  section.blocks?.forEach((block) => {
    switch (block.type) {
      case 'paragraph':
      case 'heading':
        parts.push(block.text);
        break;
      case 'list':
        parts.push(block.items.join(' '));
        break;
      case 'code':
        parts.push(block.code);
        break;
      case 'callout':
        parts.push(block.title, block.text);
        break;
      case 'table':
        parts.push(block.headers.join(' '), block.rows.flat().join(' '));
        break;
    }
  });

  section.endpoints?.forEach((endpoint) => {
    parts.push(endpoint.label, endpoint.method, endpoint.path, endpoint.description);
  });

  return parts.join(' ').toLowerCase();
}

// Token-based so the pills keep their contrast in both themes.
const METHOD_STYLES: Record<HttpMethod, string> = {
  GET: 'border-success/35 bg-success/10 text-success',
  POST: 'border-primary/35 bg-primary/10 text-primary',
  PATCH: 'border-warning/35 bg-warning/10 text-warning',
  DELETE: 'border-error/35 bg-error/10 text-error',
};

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 1400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      onClick={copy}
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background/60 text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
      type="button"
      aria-label={`Copy ${text}`}
    >
      {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
    </button>
  );
}

function EndpointCard({ endpoint }: { endpoint: EndpointItem }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-background/50 p-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-md border px-2 py-0.5 font-mono text-[0.65rem] font-semibold uppercase tracking-[0.08em] ${METHOD_STYLES[endpoint.method]}`}
          >
            {endpoint.method}
          </span>
          <p className="font-medium text-foreground">{endpoint.label}</p>
        </div>

        <p className="mt-1.5 break-all font-mono text-xs text-primary/90">{endpoint.path}</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {endpoint.description}
        </p>
      </div>

      <CopyButton text={endpoint.path} />
    </div>
  );
}

export default function Docs() {
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState('introduction');

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();

    if (!q) {
      return sections;
    }

    return sections.filter((section) => searchableText(section).includes(q));
  }, [query]);

  const scrollToSection = (id: string) => {
    setActiveId(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="relative min-h-screen overflow-hidden px-6 pb-24 pt-8 md:pt-10">
      <Aurora />

      <div className="relative mx-auto max-w-7xl">
        <FadeIn>
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="font-display text-4xl font-bold tracking-tight text-gradient md:text-5xl">
              Documentation
            </h1>
            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
              The HTTP API as the Authrix backend implements it: sessions and CSRF,
              API keys and scopes, OTP flows, rate limits, usage metrics and billing.
            </p>
          </div>
        </FadeIn>

        <FadeIn delay={0.08}>
          <div className="mx-auto mt-10 max-w-2xl">
            <div className="relative" role="search">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <label htmlFor="docs-search" className="sr-only">
                Search documentation
              </label>
              <input
                id="docs-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search documentation, endpoints, or concepts..."
                className="w-full rounded-xl border border-border bg-background/60 py-3.5 pl-11 pr-4 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>
        </FadeIn>

        <div className="mt-14 grid gap-10 lg:grid-cols-[240px_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-28 space-y-1 rounded-2xl border border-border glass-panel p-3">
              {sections.map((section) => {
                const active = activeId === section.id;

                return (
                  <button
                    key={section.id}
                    onClick={() => scrollToSection(section.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium transition-colors ${active
                        ? 'bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:bg-surface-elevated/70 hover:text-foreground'
                      }`}
                    type="button"
                  >
                    <section.icon className="h-4 w-4 shrink-0" />
                    {section.title}
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="min-w-0">
            <div className="mb-8 flex gap-2 overflow-x-auto pb-2 lg:hidden">
              {sections.map((section) => (
                <button
                  key={section.id}
                  onClick={() => scrollToSection(section.id)}
                  className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${activeId === section.id
                      ? 'border-primary/50 bg-primary/10 text-primary'
                      : 'border-border bg-surface-elevated/60 text-muted-foreground'
                    }`}
                  type="button"
                >
                  {section.title}
                </button>
              ))}
            </div>

            {filteredSections.length === 0 ? (
              <div className="rounded-3xl border border-border glass-panel p-12 text-center">
                <h3 className="font-display text-2xl font-bold text-foreground">
                  No documentation results
                </h3>
                <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
                  No section matches your search. Try a keyword such as scope, CSRF,
                  OTP, lockout, rollup or webhook.
                </p>
              </div>
            ) : (
              <div className="space-y-14">
                {filteredSections.map((section) => (
                  <section
                    key={section.id}
                    id={section.id}
                    className="scroll-mt-32 rounded-3xl border border-border glass-panel p-6 md:p-8"
                  >
                    <div className="mb-6 flex items-center gap-3">
                      <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <section.icon className="h-5 w-5" />
                      </div>

                      <div>
                        <h2 className="font-display text-2xl font-bold text-foreground">
                          {section.title}
                        </h2>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                          {section.summary}
                        </p>
                      </div>
                    </div>

                    {section.blocks ? (
                      <div className="[&>div>h2:first-child]:mt-0">
                        <ContentBlocks blocks={section.blocks} />
                      </div>
                    ) : null}

                    {section.endpoints ? (
                      <div className="mt-8">
                        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
                          Endpoints
                        </p>
                        <div className="mt-3 grid gap-3">
                          {section.endpoints.map((endpoint) => (
                            <EndpointCard key={`${endpoint.method}-${endpoint.path}-${endpoint.label}`} endpoint={endpoint} />
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
