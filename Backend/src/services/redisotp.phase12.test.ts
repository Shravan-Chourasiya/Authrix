import assert from "node:assert/strict";
import test from "node:test";
import { createOtpService } from "./redisotp.service.js";

class MemoryRedis {
	private readonly values = new Map<string, string>();
	private readonly expirations = new Map<string, number>();

	private read(key: string): string | null {
		const expiresAt = this.expirations.get(key);
		if (expiresAt !== undefined && expiresAt <= Date.now()) {
			this.values.delete(key);
			this.expirations.delete(key);
		}
		return this.values.get(key) ?? null;
	}

	async get(key: string): Promise<string | null> {
		return this.read(key);
	}

	async setex(key: string, seconds: number, value: string): Promise<"OK"> {
		this.values.set(key, value);
		this.expirations.set(key, Date.now() + seconds * 1000);
		return "OK";
	}

	async del(...keys: string[]): Promise<number> {
		let deleted = 0;
		for (const key of keys) {
			if (this.values.delete(key)) deleted++;
			this.expirations.delete(key);
		}
		return deleted;
	}

	async exists(key: string): Promise<number> {
		return this.read(key) === null ? 0 : 1;
	}

	async eval(
		script: string,
		numberOfKeys: number,
		...args: (string | number)[]
	): Promise<unknown> {
		const keys = args.slice(0, numberOfKeys).map(String);
		const values = args.slice(numberOfKeys);
		const [otpKey, attemptsKey, lockoutKey] = keys;
		if (!otpKey || !attemptsKey || !lockoutKey) {
			throw new Error("Unexpected Redis script keys");
		}
		if (values.length === 1) {
			assert.match(script, /EXISTS.*KEYS\[3\]/s);
			assert.match(script, /GET.*KEYS\[1\]/s);
			assert.match(script, /DEL.*KEYS\[1\].*KEYS\[2\]/s);
			const [rawOTP] = values;
			if (this.read(lockoutKey)) return 0;
			if (this.read(otpKey) !== rawOTP) return 0;
			await this.del(otpKey, attemptsKey);
			return 1;
		}

		assert.match(script, /INCR.*KEYS\[2\]/s);
		assert.match(script, /EXPIRE.*KEYS\[2\].*ARGV\[2\]/s);
		assert.match(script, /SET.*KEYS\[3\].*ARGV\[4\].*NX/s);
		const [rawOTP, attemptTTL, maxAttempts, lockoutTTL] = values;
		if (this.read(otpKey) !== rawOTP) return [-1, 0];
		if (this.read(lockoutKey)) {
			return [Number(this.read(attemptsKey) ?? 0), 1];
		}
		const attempts = Number(this.read(attemptsKey) ?? 0) + 1;
		this.values.set(attemptsKey, String(attempts));
		if (attempts === 1) {
			this.expirations.set(
				attemptsKey,
				Date.now() + Number(attemptTTL) * 1000,
			);
		}
		if (attempts >= Number(maxAttempts)) {
			this.values.set(lockoutKey, "1");
			this.expirations.set(
				lockoutKey,
				Date.now() + Number(lockoutTTL) * 1000,
			);
			return [attempts, 1];
		}
		return [attempts, 0];
	}

	remainingTTL(key: string): number {
		return Math.ceil(((this.expirations.get(key) ?? 0) - Date.now()) / 1000);
	}
}

test("OTP failures count atomically and enforce the lockout window", async () => {
	const redis = new MemoryRedis();
	const otpService = createOtpService(redis);
	await otpService.storeOTP("person@example.com", "123456", "verify");

	const failures = await Promise.all(
		Array.from({ length: 8 }, () =>
			otpService.verifyOTP("person@example.com", "wrong", "verify"),
		),
	);
	assert.equal(
		failures.filter((result) => result.message.startsWith("Invalid OTP.")).length,
		4,
	);
	assert.equal(
		failures.filter((result) => result.message.startsWith("Too many")).length,
		4,
	);
	assert.equal(
		redis.remainingTTL("otp:person@example.com:verify:lockout"),
		900,
	);

	await otpService.storeOTP("person@example.com", "654321", "verify");
	assert.equal(
		(
			await otpService.verifyOTP(
				"person@example.com",
				"654321",
				"verify",
			)
		).success,
		false,
	);

	await redis.del("otp:person@example.com:verify:lockout");
	assert.equal(
		(
			await otpService.verifyOTP(
				"person@example.com",
				"654321",
				"verify",
			)
		).success,
		true,
	);
	assert.equal(
		(
			await otpService.verifyOTP(
				"person@example.com",
				"654321",
				"verify",
			)
		).success,
		false,
	);
});
