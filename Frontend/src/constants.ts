export const OTP_LENGTH = 6;
export const USE_IS_VERIFIED_USER_INTERVAL = 10 * 60 * 1000; // 10 minutes in milliseconds
export const TIME_TO_WAIT_BEFORE_EXPIRY = 60 * 1000; // 1 minute in milliseconds
export const REFRESH_TIMEOUT_MS = 10_000;
export const TOKEN_ERROR_STATUSES = new Set([401, 403]);
export const TOAST_AUTO_CLOSE_DURATION = 4000; // 4 seconds

// Username check delays
export const USERNAME_CHECK_DEBOUNCE_MS = 2000; // 2 seconds
export const USERNAME_CHECK_DELAY_MS = 1500; // 1.5 seconds

// ---------------------------------------------------------------------------
// API Endpoints
//
// These MUST mirror the routes registered in Backend/src/routes/*.ts, all of
// which are mounted under BASE_URL = "/api/v1" (Backend/src/constants.ts).
// A path listed here that the backend does not register is a guaranteed 404.
// ---------------------------------------------------------------------------
export const API_ENDPOINTS = {
	AUTH: {
		LOGIN: "/api/v1/auth/login",
		REGISTER: "/api/v1/auth/register",
		LOGOUT: "/api/v1/auth/logout",
		/** POST /auth/otp/verify?purpose=<signup|reset|...> */
		VERIFY_OTP: "/api/v1/auth/otp/verify",
		/** POST /auth/otp/resend?purpose=<signup|reset|...> */
		RESEND_OTP: "/api/v1/auth/otp/resend",
		TOKEN_REFRESH: "/api/v1/auth/token/refresh",
		FORGOT_PASSWORD: "/api/v1/auth/password/forgot",
		RESET_PASSWORD: "/api/v1/auth/password/forgot/reset",
		LOGIN_AFTER_RESET: "/api/v1/auth/password/forgot/login",
		/** GET the account; PATCH to update with { field, newValue } */
		ACCOUNT: "/api/v1/auth/account",
		ACCOUNT_RECOVER: "/api/v1/auth/account/recover",
		PROFILE_UPDATE: "/api/v1/auth/account/profile",
		TWO_FA_ENABLE: "/api/v1/auth/account/2fa/enable",
		TWO_FA_CONFIRM: "/api/v1/auth/account/2fa/confirm",
		TWO_FA_VERIFY: "/api/v1/auth/account/2fa/verify",
		TWO_FA_DISABLE: "/api/v1/auth/account/2fa/disable",
		PHONE_SET: "/api/v1/auth/account/phone",
		PHONE_VERIFY: "/api/v1/auth/account/phone/verify",
		/** GET /auth/username/available?username=<name> */
		CHECK_USERNAME: "/api/v1/auth/username/available",
	},
	USER: {
		/** GET /auth/me -> { data: { isUser, user } } */
		IS_USER: "/api/v1/auth/me",
	},
	SUBSCRIPTION: {
		BUY: "/api/v1/subscription/order",
		VERIFY_PAYMENT: "/api/v1/subscription/order/verify",
	},
	APIKEY: {
		/** POST to create. The plaintext key is returned exactly once. */
		CREATE: "/api/v1/api-keys/",
		LIST: "/api/v1/api-keys/",
		update: (keyId: string) => `/api/v1/api-keys/${keyId}`,
		remove: (keyId: string) => `/api/v1/api-keys/${keyId}`,
	},
	STATS: {
		/** GET ?from=<ISO>&to=<ISO> -> { tier, buckets } */
		ALL_KEYS: "/api/v1/dashboard/api-keys",
		forKey: (keyId: string) => `/api/v1/dashboard/api-keys/${keyId}`,
	},
	SITE_ADMIN: {
		USERS: "/api/v1/site-admin/users/get-all",
		USER_FILTER: "/api/v1/site-admin/users/filter",
		user: (userId: string) => `/api/v1/site-admin/users/${userId}`,
		MODIFY_USER: "/api/v1/site-admin/users/modify",
		ASSIGN_ROLE: "/api/v1/site-admin/users/assign-role",
		FORCE_PASSWORD_RESET: "/api/v1/site-admin/users/force-password-reset",
		restoreUser: (userId: string) => `/api/v1/site-admin/users/${userId}/restore`,
		userApiKeys: (userId: string) => `/api/v1/site-admin/users/${userId}/api-keys`,
		revokeKey: (keyId: string) => `/api/v1/site-admin/api-keys/${keyId}/revoke`,
		restoreKey: (keyId: string) => `/api/v1/site-admin/api-keys/${keyId}/restore`,
		modifyKey: (keyId: string) => `/api/v1/site-admin/api-keys/${keyId}/modify`,
		rotateKey: (keyId: string) => `/api/v1/site-admin/api-keys/${keyId}/rotate`,
		blacklistKey: (keyId: string) => `/api/v1/site-admin/api-keys/${keyId}/blacklist`,
		whitelistKey: (keyId: string) => `/api/v1/site-admin/api-keys/${keyId}/whitelist`,
		deleteKey: (keyId: string) => `/api/v1/site-admin/api-keys/${keyId}`,
		CREATE_SUBSCRIPTION: "/api/v1/site-admin/users/subscription",
		userSubscription: (userId: string) => `/api/v1/site-admin/users/${userId}/subscription/`,
		AUDIT_LOGS: "/api/v1/site-admin/audit-logs",
		USER_AUDIT_LOGS: (userId: string) => `/api/v1/site-admin/audit-logs/user/${userId}`,
		AUDIT_ERRORS: "/api/v1/site-admin/audit-logs/errors",
		SECURITY_EVENTS: "/api/v1/site-admin/audit-logs/security-events",
		METRICS_USER_GROWTH: "/api/v1/site-admin/metrics/user-growth",
		METRICS_ENGAGEMENT: "/api/v1/site-admin/metrics/engagement",
		METRICS_FEATURE_USAGE: "/api/v1/site-admin/metrics/feature-usage",
		METRICS_SUBSCRIPTION_TRENDS: "/api/v1/site-admin/metrics/subscription-trends",
		API_STATS_USAGE: "/api/v1/site-admin/api-stats/usage",
		API_STATS_LATENCY: "/api/v1/site-admin/api-stats/latency",
		API_STATS_ERRORS: "/api/v1/site-admin/api-stats/errors",
	},
	/** Public, unauthenticated endpoints. */
	GENERAL: {
		CONTACT: "/api/v1/contact",
		HEALTH: "/api/v1/health",
	},
};

/**
 * OTP purposes, mirroring Backend AUTH_OTP_PURPOSES. The verify and resend
 * routes require one of these as the `?purpose=` query parameter.
 */
export const AUTH_OTP_PURPOSES = {
	VERIFY_EMAIL_REGISTER: "ve-em-or",
	VERIFY_CURRENT_EMAIL: "ve-em-cu",
	VERIFY_NEW_EMAIL: "ve-em-up",
	RESET_PASSWORD: "re-pa",
	FORGOT_PASSWORD: "fr-pa",
	ACCOUNT_RECOVERY: "ac-re",
} as const;

// Username validation — mirrors Backend USER_LIMITS (min 3, max 40)
export const USERNAME_REGEX = /^[A-Za-z][A-Za-z0-9_-]{2,39}$/;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 40;

// Bio character limit — mirrors Backend USER_LIMITS.BIO_MAX_LENGTH
export const BIO_MAX_LENGTH = 500;

// Password rules — mirrors Backend USER_LIMITS.PASSWORD_MIN_LENGTH
export const PASSWORD_MIN_LENGTH = 8;

// File upload
export const AVATAR_MAX_SIZE_MB = 5;
export const AVATAR_ACCEPTED_FORMATS = ['image/png', 'image/jpeg', 'image/gif'];

// Avatar fallback
export const DICEBEAR_AVATAR_API = 'https://api.dicebear.com/7.x/avataaars/svg';

// Razorpay
export const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

// App branding
export const APP_NAME = 'Authrix';
export const PRIMARY_COLOR = '#0EA5E9';

// Timeouts
export const COPIED_FEEDBACK_DURATION = 2000; // 2 seconds

// ---------------------------------------------------------------------------
// Subscription plans — mirrors Backend SUBSCRIPTION_PLANS
// (Backend/src/constants.ts) and the per-plan API-key caps enforced in
// Backend/src/modules/auth/controllers/apikey.controller.ts.
// Durations are in months; the backend bills in INR.
// ---------------------------------------------------------------------------
export const SUBSCRIPTION_PLANS = {
  Free:  { price: 0,  duration: 12, autoRenew: false, apiKeyLimit: 5  },
  Basic: { price: 5,  duration: 12, autoRenew: true,  apiKeyLimit: 10 },
  Pro:   { price: 15, duration: 12, autoRenew: true,  apiKeyLimit: 25 },
} as const;

export type PlanName = keyof typeof SUBSCRIPTION_PLANS;

/**
 * Marketing copy for the pricing page.
 *
 * Every line must describe capability that exists in the backend today. The
 * backend has no latency SLA, no custom-domain provisioning, no user-facing
 * webhooks and no phone support, so no such claim is made here.
 */
export const PRICING_PLANS = [
  {
    title: 'Free' as PlanName,
    price: SUBSCRIPTION_PLANS.Free.price,
    icon: 'Key',
    buttonText: 'Get started',
    isFeatured: false,
    features: [
      `Up to ${SUBSCRIPTION_PLANS.Free.apiKeyLimit} API keys`,
      'Scoped keys with IP allow-lists',
      'Email OTP verification',
      'Per-key usage metrics',
    ],
  },
  {
    title: 'Basic' as PlanName,
    price: SUBSCRIPTION_PLANS.Basic.price,
    icon: 'RefreshCw',
    buttonText: 'Choose Basic',
    isFeatured: false,
    features: [
      `Up to ${SUBSCRIPTION_PLANS.Basic.apiKeyLimit} API keys`,
      'Scoped keys with IP allow-lists',
      'Email OTP verification',
      'Per-key usage metrics',
      '12-month term with auto-renewal',
    ],
  },
  {
    title: 'Pro' as PlanName,
    price: SUBSCRIPTION_PLANS.Pro.price,
    icon: 'Zap',
    buttonText: 'Choose Pro',
    isFeatured: true,
    features: [
      `Up to ${SUBSCRIPTION_PLANS.Pro.apiKeyLimit} API keys`,
      'Scoped keys with IP allow-lists',
      'Email OTP verification',
      'Per-key usage metrics',
      '12-month term with auto-renewal',
    ],
  },
];

export const DEFAULT_PLAN = {
  name: 'Free' as PlanName,
  price: SUBSCRIPTION_PLANS.Free.price,
  features: PRICING_PLANS.find(p => p.title === 'Free')?.features ?? [],
};
