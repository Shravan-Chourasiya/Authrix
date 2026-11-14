import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { config } from "../configs/app.config.js";
import { standardResponse } from "../utils/apiResponse.utils.js";
import {
	ApiKeyDocument,
	ApiKeyStaticMethods,
} from "../types/mongoModels/apikeys.type.js";

type RequestWithApiOwner = Request & {
	apiOwnerId?: string;
	apiKeyId?: string;
	apiKeyDoc?: ApiKeyDocument;
};

// Generic 401 used for every "key not found / wrong secret / malformed" case
// so timing and response body give no information about which check failed.
const GENERIC_401 = standardResponse(
	false,
	"Unauthorized: Invalid or revoked API key",
);

/**
 * Parse a v2 key of the form  tk_<env>_<publicId>_<secret>
 * Returns null if the format doesn't match (malformed / legacy key).
 */
function parseApiKey(raw: string): { publicId: string; secret: string } | null {
	// Expected: tk_<env>_<publicId>_<secret>  (exactly 4 underscore-separated parts)
	const parts = raw.split("_");
	if (parts.length !== 4 || parts[0] !== "tk") return null;
	const publicId = parts[2];
	const secret = parts[3];
	if (!publicId || !secret) return null;
	return { publicId, secret };
}

export const apikeyHandlerFunction = async (
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	apiKeyModel: ApiKeyStaticMethods,
) => {
	const rawKey = req.headers["x-api-key"] as string | undefined;

	if (!rawKey || typeof rawKey !== "string") {
		res.locals.errorCode = "MISSING_KEY";
		return res
			.status(401)
			.json(standardResponse(false, "Unauthorized: API key is missing"));
	}

	const parsed = parseApiKey(rawKey);
	if (!parsed) {
		// Malformed key — same response as unknown key (KEY-C1)
		res.locals.errorCode = "INVALID_KEY";
		return res.status(401).json(GENERIC_401);
	}

	const { publicId, secret } = parsed;

	// Look up by publicId (unique index) — O(1), no prefix collision (KEY-C1)
	const apiKeyDoc: ApiKeyDocument | null = await apiKeyModel
		.findOne({ publicId, keyVersion: 2 })
		.select("+secretHash");

	if (!apiKeyDoc) {
		res.locals.errorCode = "REVOKED_KEY";
		return res.status(401).json(GENERIC_401);
	}

	// Verify secret with HMAC-SHA256 + timingSafeEqual BEFORE any status check
	// so we don't leak whether a key exists via timing (KEY-H1)
	const pepper = config.API_KEY_PEPPER;
	const presented = Buffer.from(
		crypto.createHmac("sha256", pepper).update(secret).digest("hex"),
	);
	const stored = Buffer.from(apiKeyDoc.secretHash);

	const secretValid =
		presented.length === stored.length &&
		crypto.timingSafeEqual(presented, stored);

	if (!secretValid) {
		res.locals.errorCode = "INVALID_KEY";
		return res.status(401).json(GENERIC_401);
	}

	// Only AFTER secret matches do we check revocation / expiry / blacklist
	if (apiKeyDoc.isRevoked || apiKeyDoc.keyStatus === "revoked") {
		res.locals.errorCode = "REVOKED_KEY";
		return res
			.status(401)
			.json(standardResponse(false, "Unauthorized: API key has been revoked"));
	}
	if (apiKeyDoc.isBlacklisted || apiKeyDoc.keyStatus === "blacklisted") {
		res.locals.errorCode = "BLACKLISTED_KEY";
		return res
			.status(401)
			.json(standardResponse(false, "Unauthorized: API key is blacklisted"));
	}
	if (apiKeyDoc.expiresAt && new Date() > apiKeyDoc.expiresAt) {
		res.locals.errorCode = "KEY_EXPIRED";
		return res
			.status(401)
			.json(standardResponse(false, "Unauthorized: API key has expired"));
	}
	if (apiKeyDoc.keyStatus !== "active") {
		res.locals.errorCode = "INVALID_KEY";
		return res.status(401).json(GENERIC_401);
	}

	req.apiOwnerId = apiKeyDoc.userId.toString();
	req.apiKeyId = String((apiKeyDoc._id as { toString(): string }).toString());
	req.apiKeyDoc = apiKeyDoc;

	next();
};
