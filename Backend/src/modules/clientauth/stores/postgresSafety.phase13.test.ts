import assert from "node:assert/strict";
import test from "node:test";

// Set required env vars before dynamic imports
Object.assign(process.env, {
	PORT: process.env.PORT || "3000",
	BASE_URL: process.env.BASE_URL || "http://localhost:3000",
	MONGO_URI: process.env.MONGO_URI || "mongodb://localhost/test",
	DB_NAME: process.env.DB_NAME || "authrix_test",
	CLIENT_MONGO_DB_URI:
		process.env.CLIENT_MONGO_DB_URI || "mongodb://localhost/test",
	CLIENT_DB_NAME: process.env.CLIENT_DB_NAME || "authrix_clients_test",
	REFRESH_TOKEN_JWT_SECRET:
		process.env.REFRESH_TOKEN_JWT_SECRET ||
		"test-refresh-secret-min32chars-padding",
	ACCESS_TOKEN_JWT_SECRET:
		process.env.ACCESS_TOKEN_JWT_SECRET ||
		"test-access-secret-min32chars-padding",
	CLIENT_JWT_SECRET:
		process.env.CLIENT_JWT_SECRET || "test-client-secret-min32chars-pad",
	TEMPORARY_JWT_SECRET:
		process.env.TEMPORARY_JWT_SECRET || "test-temporary-secret-min32chars",
	NODE_ENV: process.env.NODE_ENV || "test",
	GMAIL_USER_EMAIL: process.env.GMAIL_USER_EMAIL || "test@example.com",
	GMAIL_REFRESH_TOKEN: process.env.GMAIL_REFRESH_TOKEN || "test-refresh-token",
	GMAIL_CLIENT_ID: process.env.GMAIL_CLIENT_ID || "test-client-id",
	GMAIL_CLIENT_SECRET: process.env.GMAIL_CLIENT_SECRET || "test-client-secret",
	TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID || "test-account-sid",
	TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN || "test-auth-token",
	TWILIO_PHONE_NUMBER: process.env.TWILIO_PHONE_NUMBER || "+10000000000",
	OTP_SALT: process.env.OTP_SALT || "test-otp-salt",
	API_BASE_URL: process.env.API_BASE_URL || "/api/v1/auth",
	ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || "http://localhost:5173",
	CLOUDINARY_URL: process.env.CLOUDINARY_URL || "cloudinary://test:test@test",
	RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || "rzp_test_phase13",
	RAZORPAY_KEY_SECRET:
		process.env.RAZORPAY_KEY_SECRET || "test-razorpay-key-secret",
	RAZORPAY_WEBHOOK_SECRET:
		process.env.RAZORPAY_WEBHOOK_SECRET || "test-webhook-secret",
	TOTP_ENC_KEY:
		process.env.TOTP_ENC_KEY || Buffer.alloc(32, 3).toString("base64"),
	API_KEY_PEPPER: process.env.API_KEY_PEPPER || "a".repeat(64),
});

const { getSafePoolConfig } = await import("./postgresTenantStore.js");

// Fake resolver helpers
function fakeResolver(ip: string) {
	return async (_hostname: string, _opts: unknown) => [
		{ address: ip, family: 4 },
	];
}

function fakeResolverMulti(ips: string[]) {
	return async (_hostname: string, _opts: unknown) =>
		ips.map((address) => ({ address, family: 4 }));
}

const VALID_URL = "postgres://user:pass@db.example.com/mydb";
// Use a genuinely public IP (Cloudflare DNS) — not TEST-NET/documentation ranges
const PUBLIC_IP = "1.2.3.4";

await test("getSafePoolConfig — query string rejected", async () => {
	await assert.rejects(
		() =>
			getSafePoolConfig(
				`${VALID_URL}?host=127.0.0.1`,
				5,
				fakeResolver(PUBLIC_IP) as any,
			),
		/query parameters/i,
	);
});

await test("getSafePoolConfig — sslmode query param rejected", async () => {
	await assert.rejects(
		() =>
			getSafePoolConfig(
				`${VALID_URL}?sslmode=disable`,
				5,
				fakeResolver(PUBLIC_IP) as any,
			),
		/query parameters/i,
	);
});

await test("getSafePoolConfig — any query string rejected", async () => {
	await assert.rejects(
		() =>
			getSafePoolConfig(
				`${VALID_URL}?foo=bar`,
				5,
				fakeResolver(PUBLIC_IP) as any,
			),
		/query parameters/i,
	);
});

await test("getSafePoolConfig — loopback IP rejected", async () => {
	await assert.rejects(
		() => getSafePoolConfig(VALID_URL, 5, fakeResolver("127.0.0.1") as any),
		/public IPv4/i,
	);
});

await test("getSafePoolConfig — RFC1918 10.x rejected", async () => {
	await assert.rejects(
		() => getSafePoolConfig(VALID_URL, 5, fakeResolver("10.0.0.5") as any),
		/public IPv4/i,
	);
});

await test("getSafePoolConfig — link-local 169.254 rejected", async () => {
	await assert.rejects(
		() =>
			getSafePoolConfig(VALID_URL, 5, fakeResolver("169.254.169.254") as any),
		/public IPv4/i,
	);
});

await test("getSafePoolConfig — RFC1918 192.168 rejected", async () => {
	await assert.rejects(
		() => getSafePoolConfig(VALID_URL, 5, fakeResolver("192.168.1.10") as any),
		/public IPv4/i,
	);
});

await test("getSafePoolConfig — one private address among public ones rejected", async () => {
	await assert.rejects(
		() =>
			getSafePoolConfig(
				VALID_URL,
				5,
				fakeResolverMulti(["1.2.3.4", "10.0.0.1"]) as any,
			),
		/public IPv4/i,
	);
});

await test("getSafePoolConfig — port 22 rejected", async () => {
	await assert.rejects(
		() =>
			getSafePoolConfig(
				"postgres://user:pass@db.example.com:22/mydb",
				5,
				fakeResolver(PUBLIC_IP) as any,
			),
		/port/i,
	);
});

await test("getSafePoolConfig — port 6379 accepted (above 1024)", async () => {
	// Port 6379 >= 1024, only ports < 1024 (except 5432) are blocked.
	const cfg = await getSafePoolConfig(
		"postgres://user:pass@db.example.com:6379/mydb",
		5,
		fakeResolver(PUBLIC_IP) as any,
	);
	assert.equal(cfg.port, 6379);
});

await test("getSafePoolConfig — port 5432 accepted", async () => {
	const cfg = await getSafePoolConfig(
		"postgres://user:pass@db.example.com:5432/mydb",
		5,
		fakeResolver(PUBLIC_IP) as any,
	);
	assert.equal(cfg.port, 5432);
});

await test("getSafePoolConfig — port 6543 accepted", async () => {
	const cfg = await getSafePoolConfig(
		"postgres://user:pass@db.example.com:6543/mydb",
		5,
		fakeResolver(PUBLIC_IP) as any,
	);
	assert.equal(cfg.port, 6543);
});

await test("getSafePoolConfig — valid URL returns correct explicit config", async () => {
	const cfg = await getSafePoolConfig(
		VALID_URL,
		5,
		fakeResolver(PUBLIC_IP) as any,
	);
	// Must NOT have connectionString key
	assert.ok(
		!("connectionString" in cfg),
		"config must not contain connectionString",
	);
	assert.equal(cfg.host, PUBLIC_IP);
	assert.equal(
		(cfg.ssl as { rejectUnauthorized: boolean; servername: string })
			.rejectUnauthorized,
		true,
	);
	assert.equal(
		(cfg.ssl as { rejectUnauthorized: boolean; servername: string }).servername,
		"db.example.com",
	);
	assert.equal(cfg.user, "user");
	assert.equal(cfg.password, "pass");
	assert.equal(cfg.database, "mydb");
});

await test("getSafePoolConfig — decoded credentials", async () => {
	const cfg = await getSafePoolConfig(
		"postgres://my%40user:my%40pass@db.example.com/mydb",
		5,
		fakeResolver(PUBLIC_IP) as any,
	);
	assert.equal(cfg.user, "my@user");
	assert.equal(cfg.password, "my@pass");
});

await test("tenantPostgresConnectionSchema — rejects URL with query string", async () => {
	const { tenantPostgresConnectionSchema } =
		await import("../../../libs/zod/clientAdmin.zodschema.js");
	const result = tenantPostgresConnectionSchema.safeParse({
		connectionString: "postgres://user:pass@db.example.com/mydb?host=127.0.0.1",
	});
	assert.equal(result.success, false);
});
