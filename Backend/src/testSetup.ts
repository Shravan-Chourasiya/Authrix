/**
 * Default environment variables for tests.
 * Uses process.env.X || default so a real .env value takes precedence.
 * Load this file first in every test, or via the test runner, so that
 * modules reading process.env at import time see the right values.
 * BLD-L3: makes `npm test` pass on a clean checkout with no .env file.
 */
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
		"test-refresh-secret-padded-to-32chars-xx",
	ACCESS_TOKEN_JWT_SECRET:
		process.env.ACCESS_TOKEN_JWT_SECRET ||
		"test-access-secret-padded-to-32chars-xx",
	CLIENT_JWT_SECRET:
		process.env.CLIENT_JWT_SECRET || "test-client-secret-padded-to-32chars-x",
	TEMPORARY_JWT_SECRET:
		process.env.TEMPORARY_JWT_SECRET ||
		"test-temporary-secret-padded-32chars-x",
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
	CLOUDINARY_URL:
		process.env.CLOUDINARY_URL || "cloudinary://test:test@test",
	RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || "rzp_test_setup",
	RAZORPAY_KEY_SECRET:
		process.env.RAZORPAY_KEY_SECRET || "test-razorpay-key-secret-min32ch",
	RAZORPAY_WEBHOOK_SECRET:
		process.env.RAZORPAY_WEBHOOK_SECRET || "test-webhook-secret-min32chars-x",
	TOTP_ENC_KEY:
		process.env.TOTP_ENC_KEY || Buffer.alloc(32, 3).toString("base64"),
	// API_KEY_PEPPER must be >= 32 chars; use 64 hex chars (32 bytes hex-encoded).
	API_KEY_PEPPER: process.env.API_KEY_PEPPER || "a".repeat(64),
});
