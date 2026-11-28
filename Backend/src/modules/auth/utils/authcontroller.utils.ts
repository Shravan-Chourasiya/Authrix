import speakeasy from "speakeasy";
import qrcode from "qrcode";
import bcrypt from "bcryptjs";
import {
	AUTH_OTP_PURPOSES,
	APP_REDIS_PREFIXES,
	AUTH_CONSTANTS,
} from "../../../constants.js";
import { config } from "../../../configs/app.config.js";
import { sendVerificationEmail } from "../../../services/nodemailer.service.js";
import { otpService } from "../../../services/redisotp.service.js";
import { generateOTP, getOtpHTML } from "../../../utils/nodemailer.utils.js";
import type { NextFunction, Request, Response } from "express";
import { Model } from "mongoose";
import {
	UserDocument,
	UserStaticMethods,
} from "../../../types/mongoModels/user.type.js";
import { SessionStaticMethods } from "../../../types/mongoModels/session.type.js";
import { generateCsrfToken } from "../../../middlewares/csrf.middleware.js";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { v4 as uuidv4 } from "uuid";
import {
	sendCsrfResponse,
	standardResponse,
} from "../../../utils/apiResponse.utils.js";

export const OTP_PREFIX = APP_REDIS_PREFIXES.OTP_STORAGE;
export { AUTH_OTP_PURPOSES };

export type RequestWithUser = Request & {
	userID?: string;
	sessionId?: string;
	token?: string;
};

/** SHA-256 hex of a string — used for jti hashing */
export function sha256(value: string): string {
	return crypto.createHash("sha256").update(value).digest("hex");
}

// ── Password hashing helpers (AUTH-M4) ────────────────────────────────────────
// Controllers MUST call hashPassword() explicitly before assigning to
// passwordHash. The user-schema pre-save hook is kept only as a safety net.
/**
 * Hash a plaintext password with bcrypt at the configured salt rounds.
 */
export async function hashPassword(plainPassword: string): Promise<string> {
	return bcrypt.hash(plainPassword, AUTH_CONSTANTS.BCRYPT_SALT_ROUNDS);
}

/**
 * Compare a plaintext password against a bcrypt hash.
 */
export async function verifyPassword(
	plainPassword: string,
	passwordHash: string,
): Promise<boolean> {
	return bcrypt.compare(plainPassword, passwordHash);
}

export async function sendAndStoreOTP(
	email: string,
	purpose: string,
	docId: string,
	htmlTemplate: string,
	newValue?: string,
): Promise<{ success: boolean; message?: string }> {
	const otp = generateOTP();
	const html = getOtpHTML(otp, htmlTemplate);
	const subject = emailPurposeMapper(purpose);

	const mailSent = await sendVerificationEmail(
		config.GMAIL_USER_EMAIL,
		email,
		subject,
		html,
	);
	if (!mailSent) {
		return {
			success: false,
			message: "Failed to send email. Please try again later.",
		};
	}

	return otpService.storeOTP(email, otp, purpose, docId, newValue);
}

export const emailPurposeMapper = (purpose: string): string => {
	switch (purpose) {
		case "verifyEmailOR":
		case "ve-em-or":
			return "Email Verification for New Registration on TaskAPI";
		case "verifyEmailUP":
		case "ve-em-up":
			return "Email Verification for Email Update on TaskAPI";
		case "ve-em-cu":
			return "Confirm Your Current Email - TaskAPI";
		case "resetPassword":
		case "fr-pa":
			return "Password Reset Verification for Your TaskAPI Account";
		case "up-pa":
			return "Confirm Password Change - TaskAPI";
		case "accountRecovery":
		case "ac-re":
			return "Account Recovery Verification for Your TaskAPI Account";
		case "resendOtp":
			return "OTP Verification for Your TaskAPI Account";
		case "forgotPassword":
			return "Password Reset Verification for Your TaskAPI Account";
		case "deleteAccount":
			return "Account Deletion Scheduled for Your TaskAPI Account";
		default:
			return "Email Verification";
	}
};

export const generateTOTPSecret = async (email: string) => {
	// AUTH-L5: use APP_NAME env for the TOTP issuer label (was "MyApp").
	const appName = config.APP_NAME || "Authrix";
	const secret = speakeasy.generateSecret({
		name: `${appName} (${email})`,
		length: 24,
	});
	if (!secret || !secret.otpauth_url) {
		return null;
	}

	try {
		const qrCodeDataURL = await qrcode.toDataURL(secret.otpauth_url);
		return {
			base32: secret.base32,
			qrCodeDataURL,
		};
	} catch {
		return null; // qrcode.toDataURL can reject
	}
};

export const verifyTOTP = (secret: string, token: string) => {
	if (!secret || !token) return false;
	return speakeasy.totp.verify({
		secret,
		encoding: "base32",
		token,
		window: 1, // allow ±30s drift
	});
};

/**
 * Verify a TOTP code AND return the time step it was generated at.
 * Used for replay protection (AUTH-M2): the caller stores the step and
 * rejects any future code whose step is <= the stored value.
 */
export function verifyTOTPWithStep(
	secret: string,
	token: string,
): { valid: boolean; step?: number } {
	if (!secret || !token) return { valid: false };
	const delta = speakeasy.totp.verifyDelta({
		secret,
		encoding: "base32",
		token,
		window: 1, // allow ±1 step (±30s drift)
	});
	if (!delta) return { valid: false };
	const currentStep = Math.floor(Date.now() / 1000 / 30);
	return { valid: true, step: currentStep + delta.delta };
}

// ── TOTP secret encryption at rest (AUTH-M2f) ─────────────────────────────────
// AES-256-GCM with a 32-byte key from TOTP_ENC_KEY env.  Each encryption
// uses a random 12-byte IV.  Stored format: iv:tag:ciphertext (all base64).
// Legacy plaintext base32 secrets are detected by the absence of ":" and
// returned as-is so they can be lazily re-encrypted after successful verify.

const AES_ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getTotpKey(): Buffer {
	const key = Buffer.from(config.TOTP_ENC_KEY, "base64");
	if (
		key.length !== 32 ||
		key.toString("base64") !== config.TOTP_ENC_KEY
	) {
		throw new Error("TOTP_ENC_KEY must be 32 bytes (base64-encoded)");
	}
	return key;
}

/**
 * Encrypt a TOTP secret (base32 string) for storage.
 */
export function encryptSecret(plaintext: string): string {
	const key = getTotpKey();
	const iv = crypto.randomBytes(IV_LENGTH);
	const cipher = crypto.createCipheriv(AES_ALGORITHM, key, iv);
	const ciphertext = Buffer.concat([
		cipher.update(plaintext, "utf8"),
		cipher.final(),
	]);
	const tag = cipher.getAuthTag();
	return `${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
}

/**
 * Decrypt a TOTP secret.  If the value has no ":" it is a legacy plaintext
 * secret — return it as-is so the caller can re-encrypt and persist.
 */
export function decryptSecret(encrypted: string): string {
	if (!encrypted || !encrypted.includes(":")) return encrypted;
	const parts = encrypted.split(":");
	if (parts.length !== 3) {
		throw new Error("Stored TOTP secret has an invalid encrypted format");
	}
	const [ivPart, tagPart, ciphertextPart] = parts;
	if (!ivPart || !tagPart || !ciphertextPart) {
		throw new Error("Stored TOTP secret has invalid encryption data");
	}
	const key = getTotpKey();
	const iv = Buffer.from(ivPart, "base64");
	const tag = Buffer.from(tagPart, "base64");
	const ciphertext = Buffer.from(ciphertextPart, "base64");
	if (
		iv.length !== IV_LENGTH ||
		tag.length !== 16 ||
		ciphertext.length === 0
	) {
		throw new Error("Stored TOTP secret has invalid encryption data");
	}
	const decipher = crypto.createDecipheriv(AES_ALGORITHM, key, iv);
	decipher.setAuthTag(tag);
	const plaintext = Buffer.concat([
		decipher.update(ciphertext),
		decipher.final(),
	]);
	return plaintext.toString("utf8");
}

/**
 * Check whether a stored secret is already encrypted (has the iv:tag:ciphertext
 * format) or is legacy plaintext.
 */
export function isSecretEncrypted(value: string): boolean {
	return value.includes(":");
}

// ── Backup codes (AUTH-M2d) ───────────────────────────────────────────────────
// 10 single-use codes generated on 2FA enable.  Only SHA-256 hashes are
// stored; the plaintext codes are returned once to the user.

/**
 * Generate 10 random backup codes and their SHA-256 hashes.
 * Returns { codes (plaintext, shown once), hashes (for storage) }.
 */
export function generateBackupCodes(): {
	codes: string[];
	hashes: string[];
} {
	const codes: string[] = [];
	const hashes: string[] = [];
	for (let i = 0; i < 10; i++) {
		const code = crypto.randomBytes(6).toString("hex"); // 12 hex chars
		codes.push(code);
		hashes.push(hashBackupCode(code));
	}
	return { codes, hashes };
}

export function hashBackupCode(backupCode: string): string {
	return crypto
		.createHash("sha256")
		.update(backupCode.trim().toLowerCase())
		.digest("hex");
}

/**
 * Verify a backup code against a list of stored hashes using timingSafeEqual.
 * Returns the index of the matching unused code, or -1.
 */
export function findBackupCodeIndex(
	backupCode: string,
	storedHashes: { hash: string; used: boolean }[],
): number {
	const providedHash = hashBackupCode(backupCode);
	const providedBuf = Buffer.from(providedHash, "hex");
	for (let i = 0; i < storedHashes.length; i++) {
		const storedCode = storedHashes[i];
		if (!storedCode || storedCode.used) continue;
		const storedBuf = Buffer.from(storedCode.hash, "hex");
		if (
			storedBuf.length === providedBuf.length &&
			crypto.timingSafeEqual(storedBuf, providedBuf)
		) {
			return i;
		}
	}
	return -1;
}

export const issueTokensAndCreateSession = async (
	req: Request,
	res: Response,
	next: NextFunction,
	sessionModel: SessionStaticMethods,
	isUser: UserDocument,
	deviceId: string,
) => {
	try {
		const ISS = "authrix";
		const AUD = "authrix-client";

		const existingSession = await sessionModel.findOne({
			userId: isUser._id.toString(),
			isRevoked: false,
			deviceId,
		});

		if (existingSession) {
			const tokenFamily = crypto.randomBytes(16).toString("hex");
			const jti = crypto.randomBytes(32).toString("hex");
			const csrfToken = generateCsrfToken();

			const refreshToken = jwt.sign(
				{ id: isUser._id, tokenFamily, deviceId, type: "refresh" },
				config.REFRESH_TOKEN_JWT_SECRET,
				{ expiresIn: "7d", jwtid: jti, issuer: ISS, audience: AUD },
			);
			const accessToken = jwt.sign(
				{
					id: isUser._id,
					sessionId: existingSession._id.toString(),
					type: "access",
				},
				config.ACCESS_TOKEN_JWT_SECRET,
				{ expiresIn: "10m", issuer: ISS, audience: AUD },
			);

			await existingSession.updateOne({
				refreshJtiHash: sha256(jti),
				tokenFamily,
				csrfToken,
				isRevoked: false,
				status: "active",
				lastActivityAt: new Date(),
				refreshTokenExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
			});

			// AUTH-H3: reset failed-login counter + lock on EVERY successful
			// login, including the existing-session (returning device) branch.
			await isUser.resetFailedLogin();

			res.cookie("rfToken", refreshToken, {
				httpOnly: true,
				secure: true,
				sameSite: "none",
				maxAge: 604800000,
			});
			res.cookie("acToken", accessToken, {
				httpOnly: true,
				secure: true,
				sameSite: "none",
				maxAge: 600000,
			});
			return sendCsrfResponse(req, res, csrfToken, 200, {
				success: true,
				message: "User Logged in successfully!",
				data: {
					username: isUser.username,
					profile: isUser.profile,
					status: isUser.status,
					role: isUser.role,
				},
			});
		} else {
			const newDeviceId = uuidv4();
			const tokenFamily = crypto.randomBytes(16).toString("hex");
			const jti = crypto.randomBytes(32).toString("hex");

			const activeSessionCount = await sessionModel.countDocuments({
				userId: isUser._id.toString(),
				isRevoked: false,
			});
			if (activeSessionCount >= 5) {
				return res
					.status(403)
					.json(
						standardResponse(
							false,
							"Maximum active sessions reached. Please log out from another device.",
						),
					);
			}

			const refreshToken = jwt.sign(
				{ id: isUser._id, tokenFamily, deviceId: newDeviceId, type: "refresh" },
				config.REFRESH_TOKEN_JWT_SECRET,
				{ expiresIn: "7d", jwtid: jti, issuer: ISS, audience: AUD },
			);

			const csrfToken = generateCsrfToken();
			const newSession = await sessionModel.create([
				{
					userId: isUser._id.toString(),
					deviceId: newDeviceId,
					userAgent: req.headers["user-agent"] || "unknown",
					ipAddress: req.ip || "unknown",
					ipCountry: req.headers["cf-ipcountry"]?.toString() || "unknown",
					ipRegion: req.headers["cf-ipregion"]?.toString() || "unknown",
					ipCity: req.headers["cf-ipcity"]?.toString() || "unknown",
					tokenFamily,
					refreshJtiHash: sha256(jti),
					refreshTokenHash: "", // legacy field — unused for new sessions
					csrfToken,
					isRevoked: false,
					sessionDevices: [newDeviceId],
					status: "active",
					lastActivityAt: new Date(),
					refreshTokenExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
				},
			]);

			if (!newSession) {
				return res.status(503).json({
					message: "Failed to create session. Please try again later.",
				});
			}

			const accessToken = jwt.sign(
				{
					id: isUser._id,
					sessionId: newSession[0]?._id?.toString(),
					type: "access",
				},
				config.ACCESS_TOKEN_JWT_SECRET,
				{ expiresIn: "10m", issuer: ISS, audience: AUD },
			);

			isUser.activeSessions += 1;
			isUser.sessionDevices.push(newDeviceId);
			await isUser.resetFailedLogin();
			await isUser.updateLoginActivity(
				req.ip as string,
				req.headers["user-agent"] || "unknown",
			);
			await isUser.save();

			res.clearCookie("devid");
			res.clearCookie("tempToken");
			res.cookie("rfToken", refreshToken, {
				httpOnly: true,
				secure: true,
				sameSite: "none",
				maxAge: 604800000,
			});
			res.cookie("acToken", accessToken, {
				httpOnly: true,
				secure: true,
				sameSite: "none",
				maxAge: 600000,
			});
			res.cookie("devid", newDeviceId, {
				httpOnly: true,
				secure: true,
				sameSite: "none",
				maxAge: 604800000 * 4,
			});
			return sendCsrfResponse(req, res, csrfToken, 200, {
				...standardResponse(true, "User Logged in successfully!", null),
				data: {
					username: isUser.username,
					email: isUser.email,
					status: isUser.status,
					role: isUser.role,
					avatarUrl: isUser.profile?.avatarUrl,
				},
			});
		}
	} catch (err: unknown) {
		next(err);
	}
};
