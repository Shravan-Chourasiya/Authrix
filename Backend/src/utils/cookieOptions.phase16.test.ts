/**
 * Phase 7 / DEP-M1: Cookie options helper test.
 *
 * Verifies that the cookie helper returns Secure + HttpOnly in production
 * and the chosen SameSite/domain (Lax, no domain attribute for same-origin
 * proxy deployment).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
	getCookieOptions,
	getClearCookieOptions,
} from "./cookieOptions.utils.js";

// Tests run in development mode by default; config.NODE_ENV will be "development"
const isProduction = process.env.NODE_ENV === "production";

describe("Cookie options (Phase 7 / DEP-M1)", () => {
	it("acToken uses httpOnly, secure in production, sameSite=lax, correct maxAge", () => {
		const opts = getCookieOptions("acToken");
		assert.strictEqual(opts.httpOnly, true, "acToken must be httpOnly");
		assert.strictEqual(
			opts.secure,
			isProduction,
			"acToken.secure must match production mode",
		);
		assert.strictEqual(
			opts.sameSite,
			"lax",
			"acToken.sameSite must be lax for same-origin proxy",
		);
		assert.strictEqual(opts.path, "/", "acToken path should be /");
		assert.strictEqual(
			opts.maxAge,
			10 * 60 * 1000,
			"acToken max age should be 10 minutes",
		);
		assert.strictEqual(
			opts.domain,
			undefined,
			"acToken must not set domain (same-origin)",
		);
	});

	it("rfToken uses httpOnly, secure in production, sameSite=lax, correct maxAge", () => {
		const opts = getCookieOptions("rfToken");
		assert.strictEqual(opts.httpOnly, true, "rfToken must be httpOnly");
		assert.strictEqual(
			opts.secure,
			isProduction,
			"rfToken.secure must match production mode",
		);
		assert.strictEqual(
			opts.sameSite,
			"lax",
			"rfToken.sameSite must be lax for same-origin proxy",
		);
		assert.strictEqual(opts.path, "/", "rfToken path should be /");
		assert.strictEqual(
			opts.maxAge,
			7 * 24 * 60 * 60 * 1000,
			"rfToken max age should be 7 days",
		);
		assert.strictEqual(
			opts.domain,
			undefined,
			"rfToken must not set domain (same-origin)",
		);
	});

	it("devid uses httpOnly, secure in production, sameSite=lax, correct maxAge", () => {
		const opts = getCookieOptions("devid");
		assert.strictEqual(opts.httpOnly, true, "devid must be httpOnly");
		assert.strictEqual(
			opts.secure,
			isProduction,
			"devid.secure must match production mode",
		);
		assert.strictEqual(
			opts.sameSite,
			"lax",
			"devid.sameSite must be lax for same-origin proxy",
		);
		assert.strictEqual(opts.path, "/", "devid path should be /");
		assert.strictEqual(
			opts.maxAge,
			10 * 60 * 1000,
			"devid max age should be 10 minutes",
		);
		assert.strictEqual(
			opts.domain,
			undefined,
			"devid must not set domain (same-origin)",
		);
	});

	it("tempToken uses httpOnly, secure in production, sameSite=lax, correct maxAge", () => {
		const opts = getCookieOptions("tempToken");
		assert.strictEqual(opts.httpOnly, true, "tempToken must be httpOnly");
		assert.strictEqual(
			opts.secure,
			isProduction,
			"tempToken.secure must match production mode",
		);
		assert.strictEqual(
			opts.sameSite,
			"lax",
			"tempToken.sameSite must be lax for same-origin proxy",
		);
		assert.strictEqual(opts.path, "/", "tempToken path should be /");
		assert.strictEqual(
			opts.maxAge,
			10 * 60 * 1000,
			"tempToken max age should be 10 minutes",
		);
		assert.strictEqual(
			opts.domain,
			undefined,
			"tempToken must not set domain (same-origin)",
		);
	});

	it("getClearCookieOptions returns matching options without maxAge", () => {
		const clearOpts = getClearCookieOptions("acToken");
		assert.strictEqual(clearOpts.httpOnly, true, "clear must be httpOnly");
		assert.strictEqual(
			clearOpts.secure,
			isProduction,
			"clear.secure must match production mode",
		);
		assert.strictEqual(
			clearOpts.sameSite,
			"lax",
			"clear.sameSite must match setting options",
		);
		assert.strictEqual(clearOpts.path, "/", "clear path must match /");
		assert.strictEqual(
			clearOpts.maxAge,
			undefined,
			"clearCookie must not set maxAge",
		);
		assert.strictEqual(
			clearOpts.domain,
			undefined,
			"clearCookie must not set domain",
		);
	});

	it("all cookie names produce consistent options", () => {
		const names: Array<"acToken" | "rfToken" | "devid" | "tempToken"> = [
			"acToken",
			"rfToken",
			"devid",
			"tempToken",
		];
		for (const name of names) {
			const opts = getCookieOptions(name);
			assert.strictEqual(opts.sameSite, "lax", `${name} must use sameSite=lax`);
			assert.strictEqual(opts.httpOnly, true, `${name} must be httpOnly`);
			assert.strictEqual(opts.path, "/", `${name} path must be /`);
			assert.strictEqual(opts.domain, undefined, `${name} must not set domain`);
		}
	});

	it("secure flag is false in development, true in production", () => {
		// In development (test environment), secure should be false
		const devOpts = getCookieOptions("acToken");
		if (isProduction) {
			assert.strictEqual(
				devOpts.secure,
				true,
				"secure must be true in production",
			);
		} else {
			assert.strictEqual(
				devOpts.secure,
				false,
				"secure must be false in development (allows HTTP cookies)",
			);
		}
	});
});
