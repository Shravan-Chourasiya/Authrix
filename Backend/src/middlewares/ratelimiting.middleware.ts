import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import RedisStore, {
	type RedisReply,
	type SendCommandFn,
} from "rate-limit-redis";
import type { Request, Response } from "express";
import { redisClient } from "../configs/redis.init.js";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { config } from "../configs/app.config.js";
import constants from "../constants.js";
import { APP_REDIS_PREFIXES } from "../constants.js";

type RequestWithUser = Request & {
	userID?: string;
	apiKeyId?: string;
};

// Hash email for privacy in Redis keys
const hashEmail = (email: string): string => {
	return crypto
		.createHash("sha256")
		.update(email.toLowerCase())
		.digest("hex")
		.substring(0, 16);
};

// Custom Redis command sender for rate-limit-redis
const sendCommand: SendCommandFn = (command: string, ...args: string[]) =>
	redisClient.call(command, ...args) as Promise<RedisReply>;

// Custom error handler
const rateLimitHandler = (req: Request, res: Response) => {
	res.status(429).json({
		success: false,
		error: "Too many requests",
		message: "You have exceeded the rate limit. Please try again later.",
		retryAfter: res.getHeader("Retry-After"),
	});
};

// ============ GENERAL API RATE LIMITER ============
export const apiRateLimiter = rateLimit({
	windowMs: constants.GENERAL_API_RL_TIME_WINDOW_MS, // 15 minutes
	limit: constants.GENERAL_API_RATE_LIMIT_MAX, // 100 requests per 15 min
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: APP_REDIS_PREFIXES.RATE_LIMIT_GENERAL_API,
	}),
	keyGenerator: (req: RequestWithUser) => {
		const userID = req.userID;
		const ip = ipKeyGenerator((req.ip as string) || "unknown");
		return userID ? `user:${userID}` : `ip:${ip}`;
	},
	handler: rateLimitHandler,
	skip: (req) => req.method === "OPTIONS", // Skip preflight
});

// ============ AUTH RATE LIMITER (Login/Register) — email+IP composite ============
export const authRateLimiter = rateLimit({
	windowMs: constants.AUTH_RL_TIME_WINDOW_MS,
	limit: constants.AUTH_RATE_LIMIT_MAX,
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: APP_REDIS_PREFIXES.RATE_LIMIT_AUTH,
	}),
	keyGenerator: (req) => {
		// AUTH-M6: composite email+IP key; read body defensively
		const rawEmail = (req.body as Record<string, unknown>)?.email;
		const email = typeof rawEmail === "string" ? rawEmail.toLowerCase() : null;
		const ip = ipKeyGenerator((req.ip as string) || "unknown");
		return email ? `email:${hashEmail(email)}:ip:${ip}` : `ip:${ip}`;
	},
	handler: rateLimitHandler,
	skipSuccessfulRequests: true,
});

// ============ PER-IP AUTH RATE LIMITER — catches credential stuffing ============
export const authIpRateLimiter = rateLimit({
	windowMs: constants.AUTH_RL_TIME_WINDOW_MS,
	limit: constants.AUTH_RATE_LIMIT_MAX * 5, // looser per-IP cap
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: `${APP_REDIS_PREFIXES.RATE_LIMIT_AUTH}:ip`,
	}),
	keyGenerator: (req) =>
		`ip:${ipKeyGenerator((req.ip as string) || "unknown")}`,
	handler: rateLimitHandler,
	skipSuccessfulRequests: true,
});

// ============ OTP GENERATION RATE LIMITER ============
export const otpGenerationLimiter = rateLimit({
	windowMs: constants.OTP_RL_TIME_WINDOW_MS, // 10 minutes
	limit: constants.OTP_RATE_LIMIT_MAX, // 3 OTP requests per 10 min
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: APP_REDIS_PREFIXES.RATE_LIMIT_OTP_GENERATION,
	}),
	keyGenerator: (req) => {
		// RL-L1: guard against undefined body (Express 5 body parser not matched)
		const rawEmail = (req.body as Record<string, unknown> | undefined)?.email;
		const email = typeof rawEmail === "string" ? rawEmail.toLowerCase() : null;
		const ip = ipKeyGenerator((req.ip as string) || "unknown");
		return email ? `email:${hashEmail(email)}` : `ip:${ip}`;
	},
	handler: rateLimitHandler,
});

// ============ OTP VERIFICATION RATE LIMITER ============
export const otpVerificationLimiter = rateLimit({
	windowMs: constants.OTP_RL_TIME_WINDOW_MS, // 10 minutes
	limit: constants.OTP_RATE_LIMIT_MAX, // 5 verification attempts per 10 min
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: APP_REDIS_PREFIXES.RATE_LIMIT_OTP_VERIFICATION,
	}),
	keyGenerator: (req) => {
		// RL-L1: guard against undefined body (Express 5 body parser not matched)
		const rawEmail = (req.body as Record<string, unknown> | undefined)?.email;
		const email = typeof rawEmail === "string" ? rawEmail.toLowerCase() : null;
		const ip = ipKeyGenerator((req.ip as string) || "unknown");
		return email ? `email:${hashEmail(email)}` : `ip:${ip}`;
	},
	handler: rateLimitHandler,
	skipSuccessfulRequests: true, // Only count failed verifications
});

// ============ 2FA VERIFY RATE LIMITER (AUTH-M2c) ============
// Per-user limiter keyed by userId from the temp token (verify endpoint) or
// req.userID (disable endpoint).  5 attempts / 5 minutes, only failed
// attempts count so a successful verification resets the window.
export const twoFAVerifyLimiter = rateLimit({
	windowMs: 5 * 60 * 1000, // 5 minutes
	limit: 5, // 5 attempts
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({ sendCommand, prefix: "rl:2fa:" }),
	keyGenerator: (req) => {
		// For the verify endpoint the userId is in the temp-token cookie.
		const tempToken = req.cookies?.tempToken;
		if (tempToken && typeof tempToken === "string") {
			try {
				const decoded = jwt.verify(tempToken, config.TEMP_TOKEN_JWT_SECRET, {
					algorithms: ["HS256"],
					issuer: "authrix",
					audience: "authrix-2fa",
				});
				if (
					typeof decoded !== "string" &&
					decoded.type === "temp" &&
					typeof decoded.id === "string"
				) {
					return `user:${decoded.id}`;
				}
			} catch {
				// Invalid temporary tokens are limited by IP instead.
			}
		}
		// For the disable endpoint req.userID is set by accessTokenHandler.
		const userId = (req as Request & { userID?: string }).userID;
		if (userId) return `user:${userId}`;
		return `ip:${ipKeyGenerator((req.ip as string) || "unknown")}`;
	},
	handler: rateLimitHandler,
	skipSuccessfulRequests: true,
});

// ============ PROFILE UPDATE RATE LIMITER ============
export const profileUpdateLimiter = rateLimit({
	windowMs: constants.PROFILE_UPDATE_RL_TIME_WINDOW_MS, // 2 minutes
	limit: constants.PROFILE_UPDATE_RATE_LIMIT_MAX, // 1 profile update request per 2 min
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: APP_REDIS_PREFIXES.RATE_LIMIT_PROFILE_UPDATE,
	}),
	keyGenerator: (req: RequestWithUser) => {
		// BE-M1: key by userID (from accessTokenHandler), not client-controlled devId
		const userID = req.userID;
		const ip = ipKeyGenerator((req.ip as string) || "unknown");
		return userID ? `user:${userID}` : `ip:${ip}`;
	},
	handler: rateLimitHandler,
	skipFailedRequests: true, // Only count successful profile updates
});

// ============ GENERAL APIKEY RATE LIMITER ============
export const generalApiKeyLimiter = rateLimit({
	windowMs: constants.GENERAL_APIKEY_RL_TIME_WINDOW_MS, // 10 minutes
	limit: constants.GENERAL_APIKEY_RATE_LIMIT_MAX, // 5 requests per 10 min
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: APP_REDIS_PREFIXES.RATE_LIMIT_GENERAL_APIKEY,
	}),
	keyGenerator: (req: RequestWithUser) => {
		const userID = req.userID;
		const ip = ipKeyGenerator((req.ip as string) || "unknown");
		return userID ? `user:${userID}` : `ip:${ip}`;
	},
	handler: rateLimitHandler,
});

// ============ APIKEY CREATION RATE LIMITER ============
export const apiCreationLimiter = rateLimit({
	windowMs: constants.APIKEY_CREATION_RL_TIME_WINDOW_MS, // 2 minutes
	limit: constants.APIKEY_CREATION_RATE_LIMIT_MAX, // 1 API key creation request per 2 min
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: APP_REDIS_PREFIXES.RATE_LIMIT_APIKEY_CREATION,
	}),
	keyGenerator: (req: RequestWithUser) => {
		const userID = req.userID;
		const ip = ipKeyGenerator((req.ip as string) || "unknown");
		return userID ? `user:${userID}` : `ip:${ip}`;
	},
	handler: rateLimitHandler,
	skipSuccessfulRequests: true, // Only count failed creation attempts
});

// ============ APIKEY UPDATION RATE LIMITER ============
export const apiKeyUpdateLimiter = rateLimit({
	windowMs: constants.APIKEY_UPDATE_RL_TIME_WINDOW_MS, // 10 minutes
	limit: constants.APIKEY_UPDATE_RATE_LIMIT_MAX, // 5 requests per 10 min
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: APP_REDIS_PREFIXES.RATE_LIMIT_APIKEY_UPDATE,
	}),
	keyGenerator: (req: RequestWithUser) => {
		const userID = req.userID;
		const ip = ipKeyGenerator((req.ip as string) || "unknown");
		return userID ? `user:${userID}` : `ip:${ip}`;
	},
	handler: rateLimitHandler,
	skipSuccessfulRequests: true, // Only count failed verifications
});

// ============ RATE LIMITER FOR CALLS WITH API KEYS [X-API-KEY] ============
export const apikeyUsageLimiter = rateLimit({
	windowMs: constants.APIKEY_USAGE_RL_TIME_WINDOW_MS, // 10 minutes
	limit: constants.APIKEY_USAGE_RATE_LIMIT_MAX, // 50 requests per 10 min
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: APP_REDIS_PREFIXES.RATE_LIMIT_APIKEY_USAGE,
	}),
	keyGenerator: (req: RequestWithUser) => {
		const apiKeyId = req.apiKeyId;
		const ip = ipKeyGenerator((req.ip as string) || "unknown");
		return apiKeyId ? `keyid:${apiKeyId}` : `ip:${ip}`;
	},
	handler: rateLimitHandler,
});

// ============ CONTACT FORM RATE LIMITER (BE-M2) ============
export const contactLimiter = rateLimit({
	windowMs: 60 * 60 * 1000, // 1 hour
	limit: 3, // 3 requests per hour per IP and per email
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: "rl:contact:",
	}),
	keyGenerator: (req) => {
		// Composite key: IP + email (if present)
		const rawEmail = (req.body as Record<string, unknown> | undefined)?.email;
		const email = typeof rawEmail === "string" ? rawEmail.toLowerCase() : null;
		const ip = ipKeyGenerator((req.ip as string) || "unknown");
		return email ? `email:${hashEmail(email)}:ip:${ip}` : `ip:${ip}`;
	},
	handler: rateLimitHandler,
});

// ============ USERNAME CHECK RATE LIMITER (BE-L1) ============
export const usernameCheckLimiter = rateLimit({
	windowMs: 10 * 60 * 1000, // 10 minutes
	limit: 30, // 30 requests per 10 minutes per IP
	standardHeaders: "draft-7",
	legacyHeaders: false,
	store: new RedisStore({
		sendCommand,
		prefix: "rl:username:",
	}),
	keyGenerator: (req) => {
		return `ip:${ipKeyGenerator((req.ip as string) || "unknown")}`;
	},
	handler: rateLimitHandler,
});
