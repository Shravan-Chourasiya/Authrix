import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import {
	adminAddNewUserSchema,
	adminModifyUserSchema,
	adminUserListQuerySchema,
} from "../../../libs/zod/clientAdmin.zodschema.js";
import { ZodValidatorMiddleware } from "../../../middlewares/zodvalidation.middleware.js";
import { requireApiOwnerSession } from "../../../middlewares/requireApiOwnerSession.middleware.js";
import type { TenantStore, TenantUserRecord } from "../types/tenantStore.type.js";
import type { ClientSessionStaticMethods } from "../types/clientSession.type.js";
import {
	getAllUsersList,
	modifyUser,
} from "./clientAdmin.controller.js";

function createResponse() {
	let statusCode = 200;
	let body: unknown;
	const response = {
		status(code: number) {
			statusCode = code;
			return this;
		},
		json(payload: unknown) {
			body = payload;
			return this;
		},
	};
	return {
		response: response as unknown as Response,
		get statusCode() {
			return statusCode;
		},
		get body() {
			return body;
		},
	};
}

test("strict admin schemas reject tenant IDs and sensitive fields", () => {
	assert.equal(
		adminModifyUserSchema.safeParse({
			userNewData: { role: "user", clientId: "another-tenant" },
		}).success,
		false,
	);
	assert.equal(
		adminModifyUserSchema.safeParse({
			userNewData: { passwordHash: "attacker-value" },
		}).success,
		false,
	);
	assert.equal(
		adminAddNewUserSchema.safeParse({
			newUserData: {
				email: "user@example.com",
				username: "sample_user",
				password: "StrongPass1!",
				emailVerified: true,
			},
		}).success,
		false,
	);
});

test("body validation middleware returns 400 for forbidden PATCH fields", () => {
	const responseState = createResponse();
	let nextCalled = false;
	const validate = ZodValidatorMiddleware(adminModifyUserSchema);
	validate(
		{
			body: { userNewData: { passwordHash: "attacker-value" } },
		} as Request,
		responseState.response,
		() => {
			nextCalled = true;
		},
	);

	assert.equal(responseState.statusCode, 400);
	assert.equal(nextCalled, false);
	assert.ok(responseState.body);
});

test("API key and session must belong to the same user", () => {
	const responseState = createResponse();
	let nextCalled = false;
	requireApiOwnerSession(
		{ apiOwnerId: "key-owner", userID: "different-user" } as unknown as Request,
		responseState.response,
		() => {
			nextCalled = true;
		},
	);

	assert.equal(responseState.statusCode, 403);
	assert.equal(nextCalled, false);
});

test("tenant user updates always use the API-key owner as clientId", async () => {
	let capturedClientId: string | undefined;
	let capturedUserId: string | undefined;
	let capturedMutation: Record<string, unknown> | undefined;
	const tenantStore = {
		updateUser(
			clientId: string,
			userId: string,
			mutation: Record<string, unknown>,
		) {
			capturedClientId = clientId;
			capturedUserId = userId;
			capturedMutation = mutation;
			return Promise.resolve(null);
		},
	} as unknown as TenantStore;
	const responseState = createResponse();

	await modifyUser(
		{
			apiOwnerId: "tenant-a",
			params: { userId: "64f000000000000000000001" },
			body: {
				userNewData: {
					role: "moderator",
					clientId: "tenant-b",
				},
			},
		} as unknown as Request,
		responseState.response,
		() => {},
		tenantStore,
		{ deleteMany: async () => ({}) } as unknown as ClientSessionStaticMethods,
	);

	assert.equal(capturedClientId, "tenant-a");
	assert.equal(capturedUserId, "64f000000000000000000001");
	assert.deepEqual(capturedMutation, { set: { role: "moderator" } });
	assert.equal(responseState.statusCode, 404);
});

test("admin status changes revoke the tenant user's client sessions", async () => {
	let revokedFilter: Record<string, unknown> | undefined;
	const updatedUser = {
		_id: "64f000000000000000000001",
		clientId: "tenant-a",
		email: "person@example.com",
		emailVerified: true,
		authProvider: "email",
		role: "user",
		status: "suspended",
		profile: {},
		twoFactorEnabled: false,
		failedLoginAttempts: 0,
		isDeleted: false,
		createdAt: new Date(),
		updatedAt: new Date(),
	};
	const tenantStore = {
		updateUser: async () => updatedUser as TenantUserRecord,
	} as unknown as TenantStore;
	const clientSessionModel = {
		deleteMany: async (filter: Record<string, unknown>) => {
			revokedFilter = filter;
			return { deletedCount: 1 };
		},
	} as unknown as ClientSessionStaticMethods;
	const responseState = createResponse();

	await modifyUser(
		{
			apiOwnerId: "tenant-a",
			params: { userId: "64f000000000000000000001" },
			body: { userNewData: { status: "suspended" } },
		} as unknown as Request,
		responseState.response,
		() => {},
		tenantStore,
		clientSessionModel,
	);

	assert.equal(revokedFilter?.clientId, "tenant-a");
	assert.equal(revokedFilter?.userId, "64f000000000000000000001");
});

test("cursor pages are stable and tenant-scoped", async () => {
	const firstId = "64f000000000000000000001";
	const secondId = "64f000000000000000000002";
	const thirdId = "64f000000000000000000003";
	const pages = [
		[
			{ _id: firstId, email: "one@example.com" },
			{ _id: secondId, email: "two@example.com" },
			{ _id: thirdId, email: "three@example.com" },
		],
		[{ _id: thirdId, email: "three@example.com" }],
	];
	const filters: Record<string, unknown>[] = [];
	let requestedLimit = 0;
	const tenantStore = {
		listUsers: async (input: {
			clientId: string;
			limit: number;
			cursor?: string;
		}) => {
			filters.push(input);
			requestedLimit = input.limit + 1;
			const rows = pages.shift() ?? [];
			const hasMore = rows.length > input.limit;
			return {
				items: hasMore ? rows.slice(0, input.limit) : rows,
				nextCursor:
					hasMore && rows[input.limit - 1]
						? rows[input.limit - 1]!._id
						: null,
			};
		},
	} as unknown as TenantStore;

	const firstResponse = createResponse();
	await getAllUsersList(
		{ apiOwnerId: "tenant-a", query: { limit: "2" } } as unknown as Request,
		firstResponse.response,
		() => {},
		tenantStore,
	);
	const firstBody = firstResponse.body as {
		data: { items: Array<{ _id: string }>; nextCursor: string | null };
	};
	assert.equal(requestedLimit, 3);
	assert.equal(filters[0]?.clientId, "tenant-a");
	assert.deepEqual(
		firstBody.data.items.map((user) => user._id),
		[firstId, secondId],
	);
	assert.equal(firstBody.data.nextCursor, secondId);

	const secondResponse = createResponse();
	await getAllUsersList(
		{
			apiOwnerId: "tenant-a",
			query: { limit: "2", cursor: firstBody.data.nextCursor },
		} as unknown as Request,
		secondResponse.response,
		() => {},
		tenantStore,
	);
	const secondBody = secondResponse.body as {
		data: { items: Array<{ _id: string }>; nextCursor: string | null };
	};
	assert.equal(filters[1]?.cursor, secondId);
	assert.deepEqual(
		secondBody.data.items.map((user) => user._id),
		[thirdId],
	);
	assert.equal(secondBody.data.nextCursor, null);
});

test("list query limits are capped at 100", () => {
	assert.equal(adminUserListQuerySchema.safeParse({ limit: "100" }).success, true);
	assert.equal(adminUserListQuerySchema.safeParse({ limit: "101" }).success, false);
});
