import type { NextFunction, Request, Response } from "express";
import { standardResponse } from "../utils/apiResponse.utils.js";

type RequestWithAdminIdentity = Request & {
	apiOwnerId?: string;
	userID?: string;
};

export function requireApiOwnerSession(
	req: Request,
	res: Response,
	next: NextFunction,
) {
	const authenticatedRequest = req as RequestWithAdminIdentity;
	if (!authenticatedRequest.apiOwnerId || !authenticatedRequest.userID) {
		return res
			.status(401)
			.json(standardResponse(false, "API key and active session are required"));
	}
	if (authenticatedRequest.userID !== authenticatedRequest.apiOwnerId) {
		return res
			.status(403)
			.json(standardResponse(false, "Session does not own this API key"));
	}
	next();
}
