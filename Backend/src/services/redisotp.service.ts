import bcrypt from "bcryptjs";
import { redisClient } from "../configs/redis.init.js";

interface PendingOTP {
	otpHash: string;
	email: string;
	userId?: string;
	purpose: string;
	newValue?: string;
	expiresAt: number;
	attemptsLeft?: number;
	failedAttempts?: number;
	createdAt?: number;
}

interface OtpRedisClient {
	get(key: string): Promise<string | null>;
	setex(key: string, seconds: number, value: string): Promise<unknown>;
	del(...keys: string[]): Promise<number>;
	exists(key: string): Promise<number>;
	eval(
		script: string,
		numberOfKeys: number,
		...args: (string | number)[]
	): Promise<unknown>;
}

const APPLY_FAILED_ATTEMPT_SCRIPT = `
if redis.call("GET", KEYS[1]) ~= ARGV[1] then
	return {-1, 0}
end
if redis.call("EXISTS", KEYS[3]) == 1 then
	return {redis.call("GET", KEYS[2]) or 0, 1}
end
local attempts = redis.call("INCR", KEYS[2])
if attempts == 1 then
	redis.call("EXPIRE", KEYS[2], ARGV[2])
end
if attempts >= tonumber(ARGV[3]) then
	redis.call("SET", KEYS[3], "1", "EX", ARGV[4], "NX")
	return {attempts, 1}
end
return {attempts, 0}
`;

const CONSUME_VERIFIED_OTP_SCRIPT = `
if redis.call("EXISTS", KEYS[3]) == 1 then
	return 0
end
if redis.call("GET", KEYS[1]) ~= ARGV[1] then
	return 0
end
redis.call("DEL", KEYS[1], KEYS[2])
return 1
`;

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_SECONDS = 15 * 60;

function getOTPKey(email: string, purpose: string, keyPrefix: string): string {
	return `${keyPrefix}${email.toLowerCase()}:${purpose}`;
}

function getAttemptKey(otpKey: string): string {
	return `${otpKey}:attempts`;
}

function getLockoutKey(otpKey: string): string {
	return `${otpKey}:lockout`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseOTPData(rawData: string): PendingOTP | null {
	try {
		const parsed: unknown = JSON.parse(rawData);
		if (
			!isRecord(parsed) ||
			typeof parsed.otpHash !== "string" ||
			typeof parsed.email !== "string" ||
			typeof parsed.purpose !== "string" ||
			typeof parsed.expiresAt !== "number"
		) {
			return null;
		}
		return {
			otpHash: parsed.otpHash,
			email: parsed.email,
			purpose: parsed.purpose,
			expiresAt: parsed.expiresAt,
			...(typeof parsed.userId === "string" && { userId: parsed.userId }),
			...(typeof parsed.newValue === "string" && {
				newValue: parsed.newValue,
			}),
			...(typeof parsed.attemptsLeft === "number" && {
				attemptsLeft: parsed.attemptsLeft,
			}),
			...(typeof parsed.failedAttempts === "number" && {
				failedAttempts: parsed.failedAttempts,
			}),
			...(typeof parsed.createdAt === "number" && {
				createdAt: parsed.createdAt,
			}),
		};
	} catch {
		return null;
	}
}

export function createOtpService(redis: OtpRedisClient) {
	return {
		async storeOTP(
			email: string,
			otp: string,
			purpose: string,
			userId?: string,
			newValue?: string,
			ttl = 600,
			keyPrefix = "otp:",
		): Promise<{ success: boolean; message?: string }> {
			const key = getOTPKey(email, purpose, keyPrefix);
			if (await redis.exists(key)) {
				await redis.del(key, getAttemptKey(key));
			}
			const otpHash = await bcrypt.hash(otp, 12);
			const data: PendingOTP = {
				otpHash,
				email: email.toLowerCase(),
				purpose,
				expiresAt: Date.now() + ttl * 1000,
				...(userId !== undefined && { userId }),
				...(newValue !== undefined && { newValue }),
			};
			await redis.setex(key, ttl, JSON.stringify(data));
			return { success: true };
		},

		async verifyOTP(
			email: string,
			otp: string,
			purpose: string,
			keyPrefix = "otp:",
		): Promise<{
			success: boolean;
			message: string;
			userId?: string;
			newValue?: string;
		}> {
			const key = getOTPKey(email, purpose, keyPrefix);
			const attemptsKey = getAttemptKey(key);
			const lockoutKey = getLockoutKey(key);
			if (await redis.exists(lockoutKey)) {
				return {
					success: false,
					message: "Too many failed attempts. Please try again later.",
				};
			}

			const rawData = await redis.get(key);
			if (!rawData) {
				return { success: false, message: "OTP not found or expired" };
			}
			const otpData = parseOTPData(rawData);
			if (!otpData) {
				await redis.del(key, attemptsKey);
				return { success: false, message: "OTP data corrupted" };
			}
			if (otpData.expiresAt <= Date.now()) {
				await redis.del(key, attemptsKey);
				return { success: false, message: "OTP not found or expired" };
			}

			const isValid = await bcrypt.compare(otp, otpData.otpHash);
			if (!isValid) {
				const remainingTTL = Math.max(
					1,
					Math.ceil((otpData.expiresAt - Date.now()) / 1000),
				);
				const result = await redis.eval(
					APPLY_FAILED_ATTEMPT_SCRIPT,
					3,
					key,
					attemptsKey,
					lockoutKey,
					rawData,
					remainingTTL,
					MAX_FAILED_ATTEMPTS,
					LOCKOUT_WINDOW_SECONDS,
				);
				if (
					!Array.isArray(result) ||
					result.length !== 2 ||
					typeof result[0] !== "number" ||
					typeof result[1] !== "number"
				) {
					throw new Error("Unexpected Redis OTP attempt script result");
				}
				const [failedAttempts, locked] = result;
				if (failedAttempts < 0) {
					return { success: false, message: "OTP not found or expired" };
				}
				if (locked === 1) {
					return {
						success: false,
						message: "Too many failed attempts. Please try again later.",
					};
				}
				return {
					success: false,
					message: `Invalid OTP. ${MAX_FAILED_ATTEMPTS - failedAttempts} attempts remaining.`,
				};
			}

			const consumed = await redis.eval(
				CONSUME_VERIFIED_OTP_SCRIPT,
				3,
				key,
				attemptsKey,
				lockoutKey,
				rawData,
			);
			if (consumed !== 1) {
				return {
					success: false,
					message: (await redis.exists(lockoutKey))
						? "Too many failed attempts. Please try again later."
						: "OTP not found or expired",
				};
			}
			return {
				success: true,
				message: "OTP verified successfully",
				...(otpData.userId !== undefined && { userId: otpData.userId }),
				newValue: otpData.newValue?.toString() || "",
			};
		},

		async otpExists(
			email: string,
			purpose: string,
			keyPrefix = "otp:",
		): Promise<boolean> {
			return (
				(await redis.exists(getOTPKey(email, purpose, keyPrefix))) === 1
			);
		},

		async getRemainingAttempts(
			email: string,
			purpose: string,
			keyPrefix = "otp:",
		): Promise<number | null> {
			const otpKey = getOTPKey(email, purpose, keyPrefix);
			const count = await redis.get(getAttemptKey(otpKey));
			return count === null
				? (await redis.exists(otpKey))
					? MAX_FAILED_ATTEMPTS
					: null
				: Math.max(0, MAX_FAILED_ATTEMPTS - Number(count));
		},

		async invalidateOTP(
			email: string,
			purpose: string,
			keyPrefix = "otp:",
		): Promise<void> {
			const key = getOTPKey(email, purpose, keyPrefix);
			await redis.del(key, getAttemptKey(key));
		},

		async getOTPData(
			email: string,
			purpose: string,
			keyPrefix = "otp:",
		): Promise<PendingOTP | null> {
			const rawData = await redis.get(getOTPKey(email, purpose, keyPrefix));
			return rawData ? parseOTPData(rawData) : null;
		},
	};
}

export const otpService = createOtpService(redisClient);
