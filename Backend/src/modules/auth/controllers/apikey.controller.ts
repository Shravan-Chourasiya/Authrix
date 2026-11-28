import { NextFunction, Request, Response } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import { config } from "../../../configs/app.config.js";
import {
	apiKeyCreationSchema,
	updateApiKeySchema,
} from "../../../libs/zod/apikey.zodschema.js";
import * as z from "zod";
import crypto from "crypto";
import { standardResponse } from "../../../utils/apiResponse.utils.js";
import mongoose, { Model } from "mongoose";
import {
	ApiKeyDocument,
	ApiKeyStaticMethods,
} from "../../../types/mongoModels/apikeys.type.js";
import {
	UserDocument,
	UserStaticMethods,
} from "../../../types/mongoModels/user.type.js";

/**
 * Generate a v2 API key.
 * Format: tk_<env>_<publicId>_<secret>
 * - publicId: 12 hex chars, unique index for DB lookup
 * - secret:   32 random bytes as hex
 * - secretHash: HMAC-SHA256(secret, API_KEY_PEPPER) stored in DB
 */
function generateApiKey(env: string): {
	fullKey: string;
	publicId: string;
	secretHash: string;
	keyHint: string;
} {
	const publicId   = crypto.randomBytes(6).toString("hex");  // 12 hex chars
	const secret     = crypto.randomBytes(32).toString("hex"); // 64 hex chars
	const pepper     = process.env.API_KEY_PEPPER ?? "";
	const secretHash = crypto.createHmac("sha256", pepper).update(secret).digest("hex");
	const fullKey    = `tk_${env}_${publicId}_${secret}`;
	const keyHint    = secret.slice(-4);
	return { fullKey, publicId, secretHash, keyHint };
}

export const createApiKeyController = async (
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
	apiKeyModel: Model<ApiKeyDocument, ApiKeyStaticMethods>,
) => {
	try {
		const {
			name,
			description,
			env,
			scopes,
			allowedIPs,
		}: z.infer<typeof apiKeyCreationSchema> = req.body;
		if (
			!name ||
			!scopes ||
			!allowedIPs ||
			!env ||
			!scopes ||
			!req.cookies.acToken
		) {
			return res
				.status(400)
				.json(standardResponse(false, "Missing required fields"));
		}

		const decoded = jwt.verify(
			req.cookies.acToken,
			config.ACCESS_TOKEN_JWT_SECRET,
		) as JwtPayload;

		const userId = decoded.id;
		const user: UserDocument | null = await userModel.findById(userId);

		if (!user) {
			return res.status(404).json(standardResponse(false, "User not found"));
		}
		if (
			(user.subscriptionExpiryDate &&
				new Date() > user.subscriptionExpiryDate) ||
			!user.subscriptionType
		) {
			return res
				.status(403)
				.json(
					standardResponse(
						false,
						"User subscription Not found, cannot create new API keys",
					),
				);
		}
			if (user.subscriptionType === "Free" && user.apiKeyCount >= 5) {
			return res
				.status(400)
				.json(standardResponse(false, "Free users can only create 5 API keys"));
		}
		if (user.subscriptionType === "Basic" && user.apiKeyCount >= 10) {
			return res
				.status(400)
				.json(
					standardResponse(false, "Basic users can only create 10 API keys"),
				);
		}
		if (user.subscriptionType === "Pro" && user.apiKeyCount >= 25) {
			return res
				.status(400)
				.json(standardResponse(false, "Pro users can only create 25 API keys"));
		}

		if (
			user.isBlackListed ||
			user.isDeleted ||
			!user.isVerified ||
			user.status !== "active"
		) {
			return res
				.status(403)
				.json(
					standardResponse(false, "User is forbidden from creating API keys"),
				);
		}
		const { fullKey, publicId, secretHash, keyHint } = generateApiKey(env);

		const apiKey: ApiKeyDocument = await apiKeyModel.create({
			userId,
			name,
			...(description !== undefined && { description }),
			publicId,
			secretHash,
			keyVersion: 2,
			keyHash: "",        // unused for v2; kept so schema doesn't reject
			keyPrefix: `tk_${env}`,
			keyHint,
			subscriptionType: user.subscriptionType,
			scopes,
			keyStatus: "active",
			allowedIPs,
			environment: env,
			expiresAt: user.subscriptionExpiryDate,
		});

		user.apiKeyCount = (user.apiKeyCount || 0) + 1;
		await user.save();

		return res.status(201).json(
			standardResponse(true, "API key created successfully", {
				apiKey: fullKey,
				apiKeyId: apiKey._id,
				apiKeyHint: keyHint,
				apiKeyCreatorId: apiKey.userId,
			}),
		);
	} catch (error) {
		next(error);
	}
};

export const listApiKeysController = async (
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
	apiKeyModel: Model<ApiKeyDocument, ApiKeyStaticMethods>,
) => {
	try {
		if (!req.cookies.acToken) {
			return res.status(401).json(standardResponse(false, "Unauthorized"));
		}

		const decoded = jwt.verify(
			req.cookies.acToken,
			config.ACCESS_TOKEN_JWT_SECRET,
		) as JwtPayload;

		const userId = decoded.id;
		const apiKeys = await apiKeyModel
			.find({ userId })
			.select("-keyHash")
			.sort({ createdAt: -1 })
			.lean();

		return res
			.status(200)
			.json(standardResponse(true, "API keys fetched successfully", apiKeys));
	} catch (error) {
		next(error);
	}
};

export const deleteApiKeyController = async (
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
	apiKeyModel: Model<ApiKeyDocument, ApiKeyStaticMethods>,
) => {
	try {
		const { keyId } = req.params;
		if (!keyId || !(typeof keyId === "string")) {
			return res.status(400).json(standardResponse(false, "keyId is required"));
		}

		if (!req.cookies.acToken) {
			return res.status(401).json(standardResponse(false, "Unauthorized"));
		}

		const decoded = jwt.verify(
			req.cookies.acToken,
			config.ACCESS_TOKEN_JWT_SECRET,
		) as JwtPayload;

		const userId = decoded.id;

		const apiKey = await apiKeyModel
			.findOneAndDelete({ _id: keyId.toString(), userId })
			.lean();

		if (!apiKey) {
			return res.status(404).json(standardResponse(false, "API key not found"));
		}
		await userModel.findByIdAndUpdate(userId, { $inc: { apiKeyCount: -1 } });
		return res
			.status(200)
			.json(standardResponse(true, "API key deleted successfully", apiKey));
	} catch (error) {
		next(error);
	}
};

export const updateApiKeyController = async (
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
	apiKeyModel: Model<ApiKeyDocument, ApiKeyStaticMethods>,
) => {
	try {
		const { keyId } = req.params;
		const { keyUpdatesDetails }: z.infer<typeof updateApiKeySchema> = req.body;
		// Note: keyId above comes from the URL (:keyId), NOT the body — no
		// collision with the body alias destructure further down.
		const keyIdStr: string = String(keyId);
		if (!keyId || !keyUpdatesDetails) {
			return res
				.status(400)
				.json(
					standardResponse(false, "keyId and keyUpdatesDetails are required"),
				);
		}
		if (!mongoose.Types.ObjectId.isValid(keyIdStr)) {
			return res
				.status(400)
				.json(standardResponse(false, "Invalid keyId format"));
		}

		if (!req.cookies.acToken) {
			return res.status(401).json(standardResponse(false, "Unauthorized"));
		}
		const decoded = jwt.verify(
			req.cookies.acToken,
			config.ACCESS_TOKEN_JWT_SECRET,
		) as JwtPayload;

		const userId = decoded.id;

		const apiKey = await apiKeyModel
			.findOneAndUpdate(
				{ _id: keyId, userId },
				{ $set: keyUpdatesDetails },
				{ new: true, runValidators: true },
			)
			.lean();

		if (!apiKey) {
			return res.status(404).json(standardResponse(false, "API key not found"));
		}

		return res
			.status(200)
			.json(standardResponse(true, "API key updated successfully", apiKey));
	} catch (error) {
		next(error);
	}
};

