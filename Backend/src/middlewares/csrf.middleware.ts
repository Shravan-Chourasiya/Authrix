import type { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { config } from "../configs/app.config.js";
import { SessionStaticMethods } from "../types/mongoModels/session.type.js";
import { tokenMiddlewareResponse } from "../utils/apiResponse.utils.js";
import { BASE_URL } from "../constants.js";

type RequestWithSession = Request & { sessionId?: string };

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// ── Token generation ──────────────────────────────────────────────────────────
export function generateCsrfToken(): string {
	return crypto.randomBytes(32).toString("hex");
}

/**
 * Routes exempt from CSRF checks.
 * These are either login/registration flows that cannot have a CSRF token yet,
 * or client-auth endpoints that authenticate via API key + bearer (no cookies).
 */
export const CSRF_EXEMPT_PATHS = new Set([
	`${BASE_URL}/auth/login`, // initial login — no session yet
	`${BASE_URL}/auth/register`, // registration — no session yet
	`${BASE_URL}/auth/otp/verify`, // OTP verify — no session yet
	`${BASE_URL}/auth/otp/resend`, // OTP resend — no session yet
	`${BASE_URL}/auth/password/forgot`, // forgot password — no session yet
	`${BASE_URL}/auth/password/forgot/reset`, // forgot password reset — no session yet
	`${BASE_URL}/auth/account/2fa/verify`, // 2FA verify — uses temp token, not session
]);

/** Prefix for client-auth routes that use API key + bearer, not cookies */
const CLIENT_AUTH_PREFIX = `${BASE_URL}/client/auth`;

function sha256hex(value: string): string {
	return crypto.createHash("sha256").update(value).digest("hex");
}

// ── Middleware factory ────────────────────────────────────────────────────────
export function createCsrfMiddleware(sessionModel: SessionStaticMethods) {
	return async function csrfProtection(
		req: RequestWithSession,
		res: Response,
		next: NextFunction,
	) {
		// 1. Non-mutating methods always pass
		if (!MUTATING_METHODS.has(req.method)) return next();

		// 2. No auth cookies → pass (unauthenticated request, e.g. login itself)
		const hasAuthCookie = Boolean(req.cookies?.acToken || req.cookies?.rfToken);
		if (!hasAuthCookie) return next();

		// 3. Exempt paths pass without CSRF header
		if (CSRF_EXEMPT_PATHS.has(req.path)) return next();
		if (req.path.startsWith(CLIENT_AUTH_PREFIX)) return next();

		// 4. At this point an auth cookie is present and the path is not exempt:
		//    the x-csrf-token header is REQUIRED.
		const tokenFromHeader = req.headers["x-csrf-token"];
		if (!tokenFromHeader || typeof tokenFromHeader !== "string") {
			return res
				.status(403)
				.json(
					tokenMiddlewareResponse(
						false,
						"CSRF token missing",
						"CsrfMissing",
						false,
					),
				);
		}

		// 5. Resolve the session.
		//    First try the access token (short-lived, 10 min).
		//    If missing/expired, fall back to the refresh token's jti hash.
		let sessionId: string | undefined;

		if (req.cookies?.acToken) {
			try {
				const decoded = jwt.verify(
					req.cookies.acToken,
					config.ACCESS_TOKEN_JWT_SECRET,
					{
						algorithms: ["HS256"],
						issuer: "authrix",
						audience: "authrix-client",
					},
				) as JwtPayload;
				if (decoded?.sessionId) {
					sessionId = decoded.sessionId as string;
				}
			} catch {
				// acToken expired/invalid — fall through to rfToken
			}
		}

		if (!sessionId && req.cookies?.rfToken) {
			try {
				const decoded = jwt.verify(
					req.cookies.rfToken,
					config.REFRESH_TOKEN_JWT_SECRET,
					{
						algorithms: ["HS256"],
						issuer: "authrix",
						audience: "authrix-client",
					},
				) as JwtPayload;
				if (
					decoded?.jti &&
					decoded?.id &&
					decoded?.deviceId &&
					decoded?.tokenFamily
				) {
					const refreshJtiHash = sha256hex(decoded.jti);
					const session = await (sessionModel as any)
						.findOne({
							userId: decoded.id,
							deviceId: decoded.deviceId,
							tokenFamily: decoded.tokenFamily,
							refreshJtiHash,
							isRevoked: false,
							status: "active",
						})
						.select("+csrfToken");
					if (session?._id) {
						sessionId = session._id.toString();
						// Constant-time comparison using session found via rfToken
						const expected = Buffer.from(session.csrfToken ?? "", "hex");
						const received = Buffer.from(tokenFromHeader, "hex");
						const isValid =
							expected.length > 0 &&
							expected.length === received.length &&
							crypto.timingSafeEqual(expected, received);
						if (!isValid) {
							return res
								.status(403)
								.json(
									tokenMiddlewareResponse(
										false,
										"Invalid CSRF token",
										"CsrfInvalid",
										false,
									),
								);
						}
						return next();
					}
				}
			} catch {
				// rfToken invalid — fall through
			}
		}

		if (!sessionId) {
			return res
				.status(401)
				.json(
					tokenMiddlewareResponse(
						false,
						"No active session",
						"Unauthorized",
						true,
					),
				);
		}

		// 6. Verify CSRF token against stored session value
		const session = await sessionModel.findById(sessionId).select("+csrfToken");

		if (!session?.csrfToken) {
			return res
				.status(403)
				.json(
					tokenMiddlewareResponse(
						false,
						"CSRF token not found in session",
						"CsrfInvalid",
						false,
					),
				);
		}

		const expected = Buffer.from(session.csrfToken, "hex");
		const received = Buffer.from(tokenFromHeader, "hex");
		const isValid =
			expected.length === received.length &&
			crypto.timingSafeEqual(expected, received);

		if (!isValid) {
			return res
				.status(403)
				.json(
					tokenMiddlewareResponse(
						false,
						"Invalid CSRF token",
						"CsrfInvalid",
						false,
					),
				);
		}

		next();
	};
}
