import "../testSetup.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateCsrfToken, CSRF_EXEMPT_PATHS } from "./csrf.middleware.js";

describe("CSRF middleware (Phase 5 / TEST-M1)", () => {
	it("generateCsrfToken returns 64-character hex string", () => {
		const token = generateCsrfToken();
		assert.strictEqual(token.length, 64);
		assert.ok(/^[0-9a-f]{64}$/.test(token));
	});

	it("CSRF_EXEMPT_PATHS includes login and register", () => {
		assert.ok(CSRF_EXEMPT_PATHS.has("/api/v1/auth/login"));
		assert.ok(CSRF_EXEMPT_PATHS.has("/api/v1/auth/register"));
	});

	it("CSRF_EXEMPT_PATHS includes OTP endpoints", () => {
		assert.ok(CSRF_EXEMPT_PATHS.has("/api/v1/auth/otp/verify"));
		assert.ok(CSRF_EXEMPT_PATHS.has("/api/v1/auth/otp/resend"));
	});

	it("CSRF_EXEMPT_PATHS includes password reset endpoints", () => {
		assert.ok(CSRF_EXEMPT_PATHS.has("/api/v1/auth/password/forgot"));
		assert.ok(CSRF_EXEMPT_PATHS.has("/api/v1/auth/password/forgot/reset"));
	});
});
