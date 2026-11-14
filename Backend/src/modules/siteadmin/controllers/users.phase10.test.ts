import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import type { Request, Response } from "express";
import type { UserStaticMethods } from "../../../types/mongoModels/user.type.js";
import type { SessionStaticMethods } from "../../../types/mongoModels/session.type.js";
import type { RawAdminEventModel } from "../models/adminEvent.type.js";

Object.assign(process.env, {
	PORT: "3000",
	BASE_URL: "http://localhost:3000",
	MONGO_URI: "mongodb://localhost/test",
	DB_NAME: "authrix_test",
	CLIENT_MONGO_DB_URI: "mongodb://localhost/test",
	CLIENT_DB_NAME: "authrix_clients_test",
	PG_DB_URI: "postgresql://localhost/test",
	REFRESH_TOKEN_JWT_SECRET: "phase10-test-refresh-secret",
	ACCESS_TOKEN_JWT_SECRET: "phase10-test-access-secret",
	CLIENT_JWT_SECRET: "phase10-test-client-secret",
	TEMPORARY_JWT_SECRET: "phase10-test-temporary-secret",
	NODE_ENV: "test",
	GMAIL_USER_EMAIL: "test@example.com",
	GMAIL_REFRESH_TOKEN: "test-refresh-token",
	GMAIL_CLIENT_ID: "test-client-id",
	GMAIL_CLIENT_SECRET: "test-client-secret",
	TWILIO_ACCOUNT_SID: "test-account-sid",
	TWILIO_AUTH_TOKEN: "test-auth-token",
	TWILIO_PHONE_NUMBER: "+10000000000",
	OTP_SALT: "phase10-test-otp-salt",
	API_BASE_URL: "/api/v1/auth",
	ALLOWED_ORIGINS: "http://localhost:5173",
	CLOUDINARY_URL: "cloudinary://test:test@test",
	RAZORPAY_KEY_ID: "rzp_test_phase10",
	RAZORPAY_KEY_SECRET: "phase10-test-razorpay-key-secret",
	RAZORPAY_WEBHOOK_SECRET: "phase10-test-webhook-secret",
	TOTP_ENC_KEY: Buffer.alloc(32, 3).toString("base64"),
	API_KEY_PEPPER: process.env.API_KEY_PEPPER || "a".repeat(64),
});

const { assignUserRole, getAllUsers, userAction } =
	await import("./users.controller.js");
const { createAdminMetricsMiddleware } =
	await import("../../../middlewares/adminMetricsCollector.middleware.js");
const { createRequireRole } =
	await import("../utils/siteAdminController.utils.js");
const { createSiteAdminRouter } =
	await import("../../../routes/siteAdmin.routes.js");
const {
	adminCreateUserSchema,
	adminUsersQuerySchema,
	adminModifyUserSchema,
	forcePasswordResetSchema,
} = await import("../schemas/siteadmin.zodschema.js");

function createResponse() {
	const emitter = new EventEmitter();
	let statusCode = 200;
	let body: unknown;
	const response = Object.assign(emitter, {
		locals: {},
		get statusCode() {
			return statusCode;
		},
		status(code: number) {
			statusCode = code;
			return this;
		},
		json(payload: unknown) {
			body = payload;
			return this;
		},
	});
	return {
		response: response as unknown as Response,
		emitter,
		get statusCode() {
			return statusCode;
		},
		get body() {
			return body;
		},
	};
}

function siteAdminRequest(
	role: "admin" | "moderator",
	userId: string,
	params: Record<string, string> = {},
	body: unknown = {},
) {
	return {
		userID: role === "admin" ? "admin-actor" : "moderator-actor",
		siteAdminUser: {
			userId: role === "admin" ? "admin-actor" : "moderator-actor",
			role,
		},
		_adminRole: role,
		method: "PATCH",
		baseUrl: "/api/v1/site-admin",
		path: "/users",
		ip: "127.0.0.1",
		params: { ...params, userId },
		body,
	} as unknown as Request;
}

function mockUserModel(
	target: Record<string, unknown> | null,
	updated: Record<string, unknown> | null = null,
	activeAdminCount = 0,
) {
	let updateCalls = 0;
	let updateInput: Record<string, unknown> | undefined;
	const model = {
		findById() {
			return {
				select() {
					return this;
				},
				lean: async () => target,
			};
		},
		findByIdAndUpdate(
			_filter: Record<string, unknown>,
			update: Record<string, unknown>,
		) {
			updateCalls += 1;
			updateInput = update;
			return {
				select: async () => updated,
			};
		},
		countDocuments: async () => activeAdminCount,
	};
	return {
		model: model as unknown as UserStaticMethods,
		get updateCalls() {
			return updateCalls;
		},
		get updateInput() {
			return updateInput;
		},
	};
}

void test("user admin routes include userId before the generic user route", () => {
	const router = createSiteAdminRouter({
		userModel: {} as UserStaticMethods,
		apiKeyModel: {} as never,
		subscriptionModel: {} as never,
		sessionModel: {} as SessionStaticMethods,
		rawEventModel: {} as never,
		adminEventModel: {} as RawAdminEventModel,
		securityEventModel: {} as never,
		Rollup5m: {} as never,
		Rollup1h: {} as never,
		Rollup1d: {} as never,
	});
	const layers = (
		router as unknown as {
			stack: { route?: { path: string; methods: Record<string, boolean> } }[];
		}
	).stack;
	const routes = layers
		.map((layer) => layer.route)
		.filter((route): route is NonNullable<typeof route> => route !== undefined);
	const paths = routes.map((route) => route.path);
	const genericUserRoute = paths.indexOf("/users/:userId");

	for (const path of [
		"/users/:userId/modify",
		"/users/:userId/force-password-reset",
		"/users/:userId/assign-role",
	]) {
		assert.ok(paths.indexOf(path) >= 0, `${path} is registered`);
		assert.ok(
			paths.indexOf(path) < genericUserRoute,
			`${path} precedes generic route`,
		);
		assert.equal(routes[paths.indexOf(path)]?.methods.patch, true);
	}
});

void test("site-admin create and modify inputs reject unsafe fields and weak passwords", () => {
	const validUserInput = {
		username: "validuser",
		email: "user@example.com",
		password: "StrongPass1!",
	};
	assert.equal(adminCreateUserSchema.safeParse(validUserInput).success, true);
	assert.equal(
		adminCreateUserSchema.safeParse({
			...validUserInput,
			password: "weakpass",
		}).success,
		false,
	);
	assert.equal(
		adminCreateUserSchema.safeParse({
			...validUserInput,
			passwordHash: "injected",
		}).success,
		false,
	);
	assert.equal(
		adminModifyUserSchema.safeParse({ role: "admin" }).success,
		false,
	);
	assert.equal(
		forcePasswordResetSchema.safeParse({ tempPassword: "anything" }).success,
		false,
	);
	assert.equal(adminUsersQuerySchema.safeParse({ limit: "100" }).success, true);
	assert.equal(
		adminUsersQuerySchema.safeParse({ limit: "101" }).success,
		false,
	);
});

void test("router role middleware rejects a non-moderator account", async () => {
	const responseState = createResponse();
	let nextCalled = false;
	const model = {
		findById() {
			return {
				select: async () => ({
					role: "user",
					status: "active",
					isDeleted: false,
					isBlackListed: false,
				}),
			};
		},
	} as unknown as UserStaticMethods;

	await createRequireRole(model)("moderator")(
		{ userID: "ordinary-user" } as unknown as Request,
		responseState.response,
		() => {
			nextCalled = true;
		},
	);

	assert.equal(responseState.statusCode, 403);
	assert.equal(nextCalled, false);
});

void test("moderators cannot suspend an administrator", async () => {
	const target = {
		_id: "admin-target",
		role: "admin",
		status: "active",
		isDeleted: false,
		isBlackListed: false,
	};
	const userModel = mockUserModel(target);
	const responseState = createResponse();

	await userAction(
		siteAdminRequest("moderator", "admin-target", { userId: "admin-target" }),
		responseState.response,
		() => {},
		userModel.model,
		{
			revokeAllUserSessions: async () => {},
		} as unknown as SessionStaticMethods,
	);

	assert.equal(responseState.statusCode, 403);
	assert.equal(userModel.updateCalls, 0);
});

void test("the last active administrator cannot be demoted", async () => {
	const userModel = mockUserModel(
		{
			_id: "last-admin",
			role: "admin",
			status: "active",
			isDeleted: false,
			isBlackListed: false,
		},
		null,
		1,
	);
	const responseState = createResponse();

	await assignUserRole(
		siteAdminRequest(
			"admin",
			"last-admin",
			{ userId: "last-admin" },
			{
				role: "moderator",
			},
		),
		responseState.response,
		() => {},
		userModel.model,
		{
			revokeAllUserSessions: async () => {},
		} as unknown as SessionStaticMethods,
	);

	assert.equal(responseState.statusCode, 409);
	assert.equal(userModel.updateCalls, 0);
});

void test("role changes revoke target sessions", async () => {
	const userModel = mockUserModel(
		{
			_id: "developer-target",
			role: "developer",
			status: "active",
			isDeleted: false,
			isBlackListed: false,
		},
		{ _id: "developer-target", role: "moderator" },
	);
	let revokedUserId: string | undefined;
	const responseState = createResponse();

	await assignUserRole(
		siteAdminRequest(
			"admin",
			"developer-target",
			{
				userId: "developer-target",
			},
			{ role: "moderator" },
		),
		responseState.response,
		() => {},
		userModel.model,
		{
			revokeAllUserSessions: async (userId: string) => {
				revokedUserId = userId;
			},
		} as unknown as SessionStaticMethods,
	);

	assert.equal(responseState.statusCode, 200);
	const updates = userModel.updateInput?.$set as
		| Record<string, unknown>
		| undefined;
	assert.equal(updates?.role, "moderator");
	assert.equal(revokedUserId, "developer-target");
});

void test("suspension revokes sessions and stores target and safe field changes", async () => {
	const userModel = mockUserModel(
		{
			_id: "regular-user",
			role: "user",
			status: "active",
			isDeleted: false,
			isBlackListed: false,
		},
		{ _id: "regular-user", status: "suspended" },
	);
	let revokedUserId: string | undefined;
	let event: Record<string, unknown> | undefined;
	const responseState = createResponse();
	const request = siteAdminRequest(
		"admin",
		"regular-user",
		{
			userId: "regular-user",
		},
		{ action: "suspend" },
	);
	const adminMetrics = createAdminMetricsMiddleware({
		create: async (createdEvent: Record<string, unknown>) => {
			event = createdEvent;
			return createdEvent;
		},
	} as unknown as RawAdminEventModel);
	adminMetrics(request, responseState.response, () => {});

	await userAction(request, responseState.response, () => {}, userModel.model, {
		revokeAllUserSessions: async (userId: string) => {
			revokedUserId = userId;
		},
	} as SessionStaticMethods);
	responseState.emitter.emit("finish");
	await new Promise((resolve) => setImmediate(resolve));

	assert.equal(responseState.statusCode, 200);
	assert.equal(revokedUserId, "regular-user");
	assert.equal(event?.targetUserId, "regular-user");
	assert.deepEqual(event?.changes, [
		{ field: "status", from: "active", to: "suspended" },
	]);
});

void test("user list cursor pagination caps each page and returns the next cursor", async () => {
	const firstId = "64f000000000000000000001";
	const secondId = "64f000000000000000000002";
	let filter: Record<string, unknown> | undefined;
	let requestedLimit = 0;
	const userModel = {
		find(query: Record<string, unknown>) {
			filter = query;
			return {
				select() {
					return this;
				},
				sort() {
					return this;
				},
				limit(limit: number) {
					requestedLimit = limit;
					return this;
				},
				lean: async () => [{ _id: firstId }, { _id: secondId }],
			};
		},
	} as unknown as UserStaticMethods;
	const responseState = createResponse();

	await getAllUsers(
		{
			siteAdminUser: { userId: "admin-actor", role: "admin" },
			query: { limit: "1" },
		} as unknown as Request,
		responseState.response,
		() => {},
		userModel,
	);

	const result = responseState.body as {
		data: { items: { _id: string }[]; nextCursor: string | null };
	};
	assert.deepEqual(filter, {});
	assert.equal(requestedLimit, 2);
	assert.deepEqual(result.data.items, [{ _id: firstId }]);
	assert.equal(result.data.nextCursor, firstId);
});
