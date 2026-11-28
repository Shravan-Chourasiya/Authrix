import type { NextFunction, Request, Response } from "express";
import { standardResponse } from "../../../utils/apiResponse.utils.js";
import { CLIENT_OTP_PURPOSES } from "../../../constants.js";
import type { ClientSessionStaticMethods } from "../types/clientSession.type.js";
import {
	verifyClientAccessToken,
	type ClientRole,
} from "../utils/clientSessionTokens.utils.js";

export type ClientAuthenticatedRequest = Request & {
	apiOwnerId?: string;
	clientUserId?: string;
	clientSessionId?: string;
	clientSessionFamilyId?: string;
	clientRole?: ClientRole;
};

export function createClientAccessTokenMiddleware(
	clientSessionModel: ClientSessionStaticMethods,
) {
	return async function requireClientAccessToken(
		req: Request,
		res: Response,
		next: NextFunction,
	) {
		const authenticatedRequest = req as ClientAuthenticatedRequest;
		if (!authenticatedRequest.apiOwnerId) {
			return res
				.status(401)
				.json(standardResponse(false, "A valid tenant API key is required"));
		}

		const authorization = req.get("authorization");
		const match = authorization?.match(/^Bearer\s+(\S+)$/i);
		if (!match) {
			return res
				.status(401)
				.json(standardResponse(false, "A bearer access token is required"));
		}

		const claims = verifyClientAccessToken(match[1]!);
		if (!claims) {
			return res
				.status(401)
				.json(standardResponse(false, "Invalid or expired access token"));
		}
		if (claims.cid !== authenticatedRequest.apiOwnerId) {
			return res
				.status(403)
				.json(standardResponse(false, "Access token belongs to another tenant"));
		}

		try {
			const session = await clientSessionModel
				.findOne({
					_id: claims.sid,
					clientId: claims.cid,
					userId: claims.sub,
					expiresAt: { $gt: new Date() },
				})
				.select("_id familyId");
			if (!session) {
				return res
					.status(401)
					.json(standardResponse(false, "Client session is no longer active"));
			}

			authenticatedRequest.clientUserId = claims.sub;
			authenticatedRequest.clientSessionId = claims.sid;
			authenticatedRequest.clientSessionFamilyId = session.familyId;
			authenticatedRequest.clientRole = claims.role;
			return next();
		} catch (error) {
			return next(error);
		}
	};
}

const authenticatedOtpPurposes = new Set<string>([
	CLIENT_OTP_PURPOSES.VERIFY_CURRENT_EMAIL,
	CLIENT_OTP_PURPOSES.VERIFY_NEW_EMAIL,
	CLIENT_OTP_PURPOSES.UPDATE_PASSWORD,
]);

export function createOtpPurposeAccessTokenMiddleware(
	clientSessionModel: ClientSessionStaticMethods,
) {
	const requireAccessToken =
		createClientAccessTokenMiddleware(clientSessionModel);
	return (req: Request, res: Response, next: NextFunction) => {
		const purpose = req.query.purpose;
		if (typeof purpose === "string" && authenticatedOtpPurposes.has(purpose)) {
			return requireAccessToken(req, res, next);
		}
		return next();
	};
}
