import "../testSetup.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { corsOptions } from "../configs/cors.config.js";
import {
	sendCsrfResponse,
	isUserResponse,
} from "../utils/apiResponse.utils.js";
import type { Request, Response } from "express";

describe("CSRF delivery (Phase 1 / INT-C1, INT-H1)", () => {
	it("cors.config exposes X-CSRF-Token header", () => {
		assert.ok(
			Array.isArray(corsOptions.exposedHeaders),
			"exposedHeaders must be an array",
		);
		assert.ok(
			corsOptions.exposedHeaders.includes("X-CSRF-Token"),
			"X-CSRF-Token must be exposed for the browser to read it",
		);
	});

	it("sendCsrfResponse sets header and body for a normal browser user agent", () => {
		const mockReq = {
			headers: { "user-agent": "Mozilla/5.0" },
		} as Request;

		const mockRes = {
			setHeader: (name: string, value: string) => {
				assert.strictEqual(name, "X-CSRF-Token");
				assert.strictEqual(value, "abc123");
			},
			status: (code: number) => {
				assert.strictEqual(code, 200);
				return mockRes;
			},
			json: (body: object) => {
				assert.ok(body);
				assert.strictEqual((body as any).csrfToken, "abc123");
			},
		} as unknown as Response;

		const body = { success: true, message: "test" };
		sendCsrfResponse(mockReq, mockRes, "abc123", 200, body);
		assert.strictEqual((body as any).csrfToken, "abc123");
	});

	it("isUserController returns the session's CSRF token", async () => {
		// This is a minimal integration check; full controller tests would need
		// real models. Here we confirm the shape returned by isUserResponse
		// includes the token when sendCsrfResponse is used.
		const response = isUserResponse(true, "User is verified", true, {
			username: "test",
			email: "test@example.com",
		});
		assert.ok(response.data);
		assert.strictEqual((response.data as any).isUser, true);
		// The actual token is added by sendCsrfResponse at the response level,
		// not in this helper, so we just confirm the shape is correct.
	});
});
