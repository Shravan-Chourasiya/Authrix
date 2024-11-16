import "../testSetup.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { detectImageType } from "../utils/imageType.utils.js";
import { escapeHtml, sanitizeEmailHeader } from "../utils/escapeHtml.utils.js";
import { ZodValidatorMiddleware } from "./zodvalidation.middleware.js";
import { contactUsSchema } from "../libs/zod/general.zodschema.js";
import type { Request, Response, NextFunction } from "express";

describe("Backend Hardening (Phase 4 / BE-M1, BE-M2, BE-M3, BE-L1)", () => {
	// BE-M1: Image type detection
	it("detectImageType accepts real PNG signature", () => {
		// PNG: 89 50 4E 47 0D 0A 1A 0A
		const pngBuffer = Buffer.from([
			0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
		]);
		assert.strictEqual(detectImageType(pngBuffer), "png");
	});

	it("detectImageType accepts real JPEG signature", () => {
		// JPEG: FF D8 FF (need at least 12 bytes for detectImageType check)
		const jpegBuffer = Buffer.from([
			0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
		]);
		assert.strictEqual(detectImageType(jpegBuffer), "jpeg");
	});

	it("detectImageType accepts real GIF signature", () => {
		// GIF: 47 49 46 38
		const gifBuffer = Buffer.from([
			0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00,
		]);
		assert.strictEqual(detectImageType(gifBuffer), "gif");
	});

	it("detectImageType accepts real WebP signature", () => {
		// WebP: RIFF at 0, WEBP at 8
		const webpBuffer = Buffer.from([
			0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
		]);
		assert.strictEqual(detectImageType(webpBuffer), "webp");
	});

	it("detectImageType rejects SVG text", () => {
		const svgBuffer = Buffer.from(
			'<svg xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="40"/></svg>',
		);
		assert.strictEqual(detectImageType(svgBuffer), null);
	});

	it("detectImageType rejects HTML", () => {
		const htmlBuffer = Buffer.from("<!DOCTYPE html><html><body></body></html>");
		assert.strictEqual(detectImageType(htmlBuffer), null);
	});

	it("detectImageType rejects PNG-named text file", () => {
		const fakeBuffer = Buffer.from("This is not an image, just text");
		assert.strictEqual(detectImageType(fakeBuffer), null);
	});

	// BE-M2: HTML escaping
	it("escapeHtml escapes <script> tags", () => {
		const malicious = '<script>alert("XSS")</script>';
		const escaped = escapeHtml(malicious);
		assert.ok(!escaped.includes("<script>"));
		assert.ok(escaped.includes("&lt;script&gt;"));
	});

	it("escapeHtml escapes all special characters", () => {
		assert.strictEqual(escapeHtml("&"), "&amp;");
		assert.strictEqual(escapeHtml("<"), "&lt;");
		assert.strictEqual(escapeHtml(">"), "&gt;");
		assert.strictEqual(escapeHtml('"'), "&quot;");
		assert.strictEqual(escapeHtml("'"), "&#39;");
	});

	it("sanitizeEmailHeader removes CR/LF", () => {
		const malicious = "Subject\r\nBcc: attacker@evil.com";
		const sanitized = sanitizeEmailHeader(malicious);
		assert.ok(!sanitized.includes("\r"));
		assert.ok(!sanitized.includes("\n"));
		assert.strictEqual(sanitized, "SubjectBcc: attacker@evil.com");
	});

	// BE-M3: Validation middleware replaces req.body with parsed data
	it("ZodValidatorMiddleware replaces req.body with parsed data", () => {
		// Use a simple non-strict schema for this test
		const testSchema = z.object({
			name: z.string(),
			email: z.string().email(),
		});

		const middleware = ZodValidatorMiddleware(testSchema);

		const mockReq = {
			body: {
				name: "Test",
				email: "test@example.com",
				unknownField: "Should be stripped by non-strict schema",
			},
		} as Request;

		const mockRes = {
			status: () => mockRes,
			json: () => mockRes,
		} as unknown as Response;

		let nextCalled = false;
		const mockNext: NextFunction = () => {
			nextCalled = true;
		};

		middleware(mockReq, mockRes, mockNext);

		// After middleware, req.body is replaced with parsed data
		assert.ok(nextCalled, "next() should have been called");
		assert.strictEqual(mockReq.body.name, "Test");
		assert.strictEqual(mockReq.body.email, "test@example.com");
		// Non-strict schema will strip unknown keys
		assert.ok(!("unknownField" in mockReq.body));
	});

	it("contactUsSchema rejects 8000-character message", () => {
		const result = contactUsSchema.safeParse({
			name: "Test",
			email: "test@example.com",
			message: "a".repeat(8000),
		});
		assert.strictEqual(result.success, false);
	});

	it("contactUsSchema accepts valid input", () => {
		const result = contactUsSchema.safeParse({
			name: "John Doe",
			email: "john@example.com",
			message: "This is a test message",
		});
		assert.strictEqual(result.success, true);
	});

	it("contactUsSchema enforces max lengths", () => {
		// Name > 100
		const longName = contactUsSchema.safeParse({
			name: "a".repeat(101),
			email: "test@example.com",
			message: "Test",
		});
		assert.strictEqual(longName.success, false);

		// Email > 254
		const longEmail = contactUsSchema.safeParse({
			name: "Test",
			email: "a".repeat(250) + "@example.com",
			message: "Test",
		});
		assert.strictEqual(longEmail.success, false);

		// Message > 2000
		const longMessage = contactUsSchema.safeParse({
			name: "Test",
			email: "test@example.com",
			message: "a".repeat(2001),
		});
		assert.strictEqual(longMessage.success, false);
	});
});
