import crypto from "crypto";
import { config } from "../../../configs/app.config.js";

/**
 * Generate a v2 API key.
 * Format: tk_<env>_<publicId>_<secret>
 * - publicId: 12 hex chars (6 random bytes), unique index for DB lookup
 * - secret:   64 hex chars (32 random bytes)
 * - secretHash: HMAC-SHA256(secret, API_KEY_PEPPER) stored in DB
 */
export function generateApiKey(env: string): {
	fullKey: string;
	publicId: string;
	secretHash: string;
	keyHint: string;
} {
	const publicId   = crypto.randomBytes(6).toString("hex");   // 12 hex chars
	const secret     = crypto.randomBytes(32).toString("hex");  // 64 hex chars
	const secretHash = hashApiKeySecret(secret);
	const fullKey    = `tk_${env}_${publicId}_${secret}`;
	const keyHint    = secret.slice(-4);
	return { fullKey, publicId, secretHash, keyHint };
}

/**
 * Hash an API key secret using HMAC-SHA256 with the configured pepper.
 */
export function hashApiKeySecret(secret: string): string {
	return crypto
		.createHmac("sha256", config.API_KEY_PEPPER)
		.update(secret)
		.digest("hex");
}
