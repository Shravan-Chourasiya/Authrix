import type { NextFunction, Request, Response } from "express";
import { standardResponse } from "../../../utils/apiResponse.utils.js";
import type { ClientUserStaticMethods } from "../types/userMongo.type.js";
import type { ClientSessionStaticMethods } from "../types/clientSession.type.js";
import type { ClientAuthenticatedRequest } from "../middlewares/clientAccessToken.middleware.js";
import {
	parseRefreshToken,
	signClientAccessToken,
	verifyClientAccessToken,
	CLIENT_ACCESS_TOKEN_TTL_SECONDS,
} from "../utils/clientSessionTokens.utils.js";
import { rotateClientRefreshToken } from "../services/clientSession.service.js";

type RequestWithApiOwner = Request & { apiOwnerId?: string };

function getSafeUser(user: {
	_id: { toString(): string };
	email: string;
	username?: string;
	role: string;
	profile: unknown;
}) {
	return {
		id: user._id.toString(),
		email: user.email,
		...(user.username ? { username: user.username } : {}),
		role: user.role,
		profile: user.profile,
	};
}

function invalidSessionResponse(res: Response) {
	return res
		.status(401)
		.json(standardResponse(false, "Invalid or expired client session"));
}

export async function refreshClientSessionController(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	clientUserModel: ClientUserStaticMethods,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const clientId = req.apiOwnerId;
		if (!clientId) {
			return res.status(401).json(standardResponse(false, "Invalid API key"));
		}

		const { refreshToken } = req.body as { refreshToken: string };
		const result = await rotateClientRefreshToken(clientSessionModel, {
			clientId,
			refreshToken,
			userAgent: req.get("user-agent") ?? "unknown",
			ip: req.ip ?? "unknown",
		});
		if (result.status !== "rotated") return invalidSessionResponse(res);

		const user = await clientUserModel.findOne({
			clientId,
			_id: result.session.userId,
			emailVerified: true,
			status: "active",
			isDeleted: false,
		});
		if (!user) {
			await clientSessionModel.deleteMany({
				clientId,
				familyId: result.session.familyId,
			});
			return invalidSessionResponse(res);
		}

		const accessToken = signClientAccessToken({
			userId: user._id.toString(),
			clientId,
			role: user.role,
			sessionId: result.session._id,
		});

		return res.status(200).json(
			standardResponse(true, "Client session refreshed", {
				user: getSafeUser(user),
				accessToken,
				refreshToken: result.refreshToken,
				expiresIn: CLIENT_ACCESS_TOKEN_TTL_SECONDS,
			}),
		);
	} catch (error) {
		return next(error);
	}
}

export async function verifyClientAccessTokenController(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const clientId = req.apiOwnerId;
		const { accessToken } = req.body as { accessToken: string };
		if (!clientId) {
			return res.status(401).json(standardResponse(false, "Invalid API key"));
		}

		const claims = verifyClientAccessToken(accessToken);
		if (!claims || claims.cid !== clientId) {
			return res.status(200).json(
				standardResponse(true, "Token is not active", { active: false }),
			);
		}

		const session = await clientSessionModel.findOne({
			_id: claims.sid,
			clientId,
			userId: claims.sub,
			expiresAt: { $gt: new Date() },
		});
		if (!session) {
			return res.status(200).json(
				standardResponse(true, "Token is not active", { active: false }),
			);
		}

		return res.status(200).json(
			standardResponse(true, "Token is active", {
				active: true,
				userId: claims.sub,
				role: claims.role,
				clientId: claims.cid,
				exp: claims.exp,
			}),
		);
	} catch (error) {
		return next(error);
	}
}

export async function logoutClientSessionController(
	req: ClientAuthenticatedRequest,
	res: Response,
	next: NextFunction,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const clientId = req.apiOwnerId;
		const userId = req.clientUserId;
		if (!clientId || !userId || !req.clientSessionId) {
			return invalidSessionResponse(res);
		}

		const { refreshToken, everywhere } = req.body as {
			refreshToken?: string;
			everywhere?: boolean;
		};
		if (everywhere) {
			await clientSessionModel.deleteMany({ clientId, userId });
		} else {
			const parsedToken = refreshToken
				? parseRefreshToken(refreshToken)
				: null;
			if (!parsedToken || parsedToken.familyId !== req.clientSessionFamilyId) {
				return invalidSessionResponse(res);
			}

			const session = await clientSessionModel
				.findOne({
					_id: req.clientSessionId,
					clientId,
					userId,
					familyId: parsedToken.familyId,
				})
				.select("+refreshHash +usedRefreshHashes");
			if (
				!session ||
				(session.refreshHash !== parsedToken.hash &&
					!session.usedRefreshHashes.includes(parsedToken.hash))
			) {
				return invalidSessionResponse(res);
			}

			await clientSessionModel.deleteOne({
				_id: req.clientSessionId,
				clientId,
				userId,
			});
		}

		return res
			.status(200)
			.json(standardResponse(true, "Logged out successfully"));
	} catch (error) {
		return next(error);
	}
}
