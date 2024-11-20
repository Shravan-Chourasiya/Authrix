import type { NextFunction, Request, Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import crypto from "crypto";
import { config } from "../configs/app.config.js";
import { tokenMiddlewareResponse } from "../utils/apiResponse.utils.js";
import { getClearCookieOptions } from "../utils/cookieOptions.utils.js";
import {
	SessionDocument,
	SessionStaticMethods,
} from "../types/mongoModels/session.type.js";
import { logger } from "../utils/logger.utils.js";

const ISS = "authrix";
const AUD = "authrix-client";
const RF_ALGOS: jwt.Algorithm[] = ["HS256"];
const AC_ALGOS: jwt.Algorithm[] = ["HS256"];

type RequestWithUser = Request & { userID?: string; sessionId?: string };

function sha256(v: string) {
	return crypto.createHash("sha256").update(v).digest("hex");
}

/** Verify access token — lightweight, signature + expiry only */
export const accessTokenHandlerFunction = async (
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	_sessionModel: SessionStaticMethods,
) => {
	const accessToken = req.cookies.acToken;
	if (!accessToken) {
		return res
			.status(401)
			.json(
				tokenMiddlewareResponse(
					false,
					"Access token not found",
					"Unauthorized",
					true,
				),
			);
	}
	const decoded = jwt.verify(accessToken, config.ACCESS_TOKEN_JWT_SECRET, {
		algorithms: AC_ALGOS,
		issuer: ISS,
		audience: AUD,
	}) as JwtPayload;

	req.userID = decoded.id;
	req.sessionId = decoded.sessionId;
	next();
};

/**
 * Refresh token handler — full rotation with atomic reuse detection.
 * Uses findOneAndUpdate to atomically swap refreshJtiHash; if the presented
 * jti hash is not the current one the token was already rotated (reuse) →
 * revoke the session and return 401.
 */
export const refreshTokenHandlerFunction = async (
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	sessionModel: SessionStaticMethods,
) => {
	const refreshToken = req.cookies.rfToken;
	if (!refreshToken) {
		return res
			.status(401)
			.json(
				tokenMiddlewareResponse(
					false,
					"Refresh token not found",
					"Unauthorized",
					true,
				),
			);
	}

	const decoded = jwt.verify(refreshToken, config.REFRESH_TOKEN_JWT_SECRET, {
		algorithms: RF_ALGOS,
		issuer: ISS,
		audience: AUD,
	}) as JwtPayload;

	const presentedJtiHash = sha256(decoded.jti ?? "");

	// Atomic compare-and-swap: only succeeds if the stored hash matches
	const session: SessionDocument | null = await (
		sessionModel as any
	).findOneAndUpdate(
		{
			userId: decoded.id,
			deviceId: decoded.deviceId,
			tokenFamily: decoded.tokenFamily,
			refreshJtiHash: presentedJtiHash,
			isRevoked: false,
			status: "active",
		},
		{ $set: { lastActivityAt: new Date() } },
		{ new: true },
	);

	if (!session) {
		// Either the session doesn't exist OR the jti hash didn't match →
		// treat as reuse: revoke only this device's session and clear cookies.
		logger.warn(
			`[auth] Refresh token reuse detected for user ${decoded.id} — revoking session`,
		);
		await (sessionModel as any).findOneAndUpdate(
			{ userId: decoded.id, deviceId: decoded.deviceId },
			{ $set: { isRevoked: true, status: "revoked", revokedAt: new Date() } },
		);
		res.clearCookie("rfToken", getClearCookieOptions("rfToken"));
		res.clearCookie("acToken", getClearCookieOptions("acToken"));
		return res
			.status(401)
			.json(
				tokenMiddlewareResponse(
					false,
					"Security alert: session revoked. Please login again.",
					"TokenReuseDetected",
					true,
				),
			);
	}

	if (session.refreshTokenExpiresAt < new Date()) {
		await session.revoke("Token expired");
		return res
			.status(401)
			.json(
				tokenMiddlewareResponse(
					false,
					"Refresh token expired",
					"TokenExpired",
					true,
				),
			);
	}

	req.userID = decoded.id;
	req.sessionId = session._id.toString();
	next();
};

/**
 * Session guard — verifies the refresh token's jti matches the session's
 * current refreshJtiHash. Used on client-admin routes.
 */
export const sessionGuardHandlerFunction = async (
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	sessionModel: SessionStaticMethods,
) => {
	const refreshToken = req.cookies.rfToken;
	if (!refreshToken) {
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

	const decoded = jwt.verify(refreshToken, config.REFRESH_TOKEN_JWT_SECRET, {
		algorithms: RF_ALGOS,
		issuer: ISS,
		audience: AUD,
	}) as JwtPayload;

	const presentedJtiHash = sha256(decoded.jti ?? "");

	const session: SessionDocument | null = await (sessionModel as any).findOne(
		{
			userId: decoded.id,
			deviceId: decoded.deviceId,
			tokenFamily: decoded.tokenFamily,
			refreshJtiHash: presentedJtiHash,
			isRevoked: false,
			status: "active",
		},
		"_id",
	);

	if (!session) {
		return res
			.status(401)
			.json(
				tokenMiddlewareResponse(
					false,
					"Session expired or revoked",
					"SessionInvalid",
					true,
				),
			);
	}

	req.userID = decoded.id;
	req.sessionId = session._id.toString();
	next();
};

/**
 * Strict auth — checks access token AND that the session it references
 * is still active. Use for sensitive operations.
 */
export const strictAuthHandlerFunction = async (
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	sessionModel: SessionStaticMethods,
) => {
	const accessToken = req.cookies.acToken;
	if (!accessToken) {
		return res
			.status(401)
			.json(
				tokenMiddlewareResponse(
					false,
					"Access token required",
					"Unauthorized",
					true,
				),
			);
	}

	const decoded = jwt.verify(accessToken, config.ACCESS_TOKEN_JWT_SECRET, {
		algorithms: AC_ALGOS,
		issuer: ISS,
		audience: AUD,
	}) as JwtPayload;

	const session: SessionDocument | null = await sessionModel.findOne({
		_id: decoded.sessionId,
		userId: decoded.id,
		status: "active",
		isRevoked: false,
	});

	if (!session) {
		return res
			.status(401)
			.json(
				tokenMiddlewareResponse(
					false,
					"Session expired or revoked",
					"SessionInvalid",
					true,
				),
			);
	}

	req.userID = decoded.id;
	req.sessionId = session._id.toString();
	next();
};
