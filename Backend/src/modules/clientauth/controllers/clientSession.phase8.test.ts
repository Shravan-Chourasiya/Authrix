import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import test from "node:test";
import type { Request, Response } from "express";
import type { ClientSessionStaticMethods } from "../types/clientSession.type.js";
import type {
	TenantStore,
	TenantUserRecord,
} from "../types/tenantStore.type.js";

process.env.CLIENT_JWT_SECRET =
	process.env.CLIENT_JWT_SECRET || "phase8-test-secret-not-for-production";
process.env.TOTP_ENC_KEY =
	process.env.TOTP_ENC_KEY || Buffer.alloc(32, 1).toString("base64");
process.env.RAZORPAY_WEBHOOK_SECRET =
	process.env.RAZORPAY_WEBHOOK_SECRET || "phase8-test-webhook-secret";
process.env.API_KEY_PEPPER = process.env.API_KEY_PEPPER || "a".repeat(64);
// Ensure all required config vars are set so app.config.ts doesn't throw on import
Object.assign(process.env, {
	PORT: process.env.PORT || "3000",
	BASE_URL: process.env.BASE_URL || "http://localhost:3000",
	MONGO_URI: process.env.MONGO_URI || "mongodb://localhost/test",
	DB_NAME: process.env.DB_NAME || "authrix_test",
	CLIENT_MONGO_DB_URI:
		process.env.CLIENT_MONGO_DB_URI || "mongodb://localhost/test",
	CLIENT_DB_NAME: process.env.CLIENT_DB_NAME || "authrix_clients_test",
	REFRESH_TOKEN_JWT_SECRET:
		process.env.REFRESH_TOKEN_JWT_SECRET || "phase8-test-refresh-secret",
	ACCESS_TOKEN_JWT_SECRET:
		process.env.ACCESS_TOKEN_JWT_SECRET || "phase8-test-access-secret",
	TEMPORARY_JWT_SECRET:
		process.env.TEMPORARY_JWT_SECRET || "phase8-test-temporary-secret",
	NODE_ENV: process.env.NODE_ENV || "test",
	GMAIL_USER_EMAIL: process.env.GMAIL_USER_EMAIL || "test@example.com",
	GMAIL_REFRESH_TOKEN: process.env.GMAIL_REFRESH_TOKEN || "test-refresh-token",
	GMAIL_CLIENT_ID: process.env.GMAIL_CLIENT_ID || "test-client-id",
	GMAIL_CLIENT_SECRET: process.env.GMAIL_CLIENT_SECRET || "test-client-secret",
	TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID || "test-account-sid",
	TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN || "test-auth-token",
	TWILIO_PHONE_NUMBER: process.env.TWILIO_PHONE_NUMBER || "+10000000000",
	OTP_SALT: process.env.OTP_SALT || "phase8-test-otp-salt",
	API_BASE_URL: process.env.API_BASE_URL || "/api/v1/auth",
	ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || "http://localhost:5173",
	CLOUDINARY_URL: process.env.CLOUDINARY_URL || "cloudinary://test:test@test",
	RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || "rzp_test_phase8",
	RAZORPAY_KEY_SECRET:
		process.env.RAZORPAY_KEY_SECRET || "phase8-test-razorpay-key-secret",
});

const { deleteAccountController, loginController } =
	await import("./clientUser.controller.js");
const {
	logoutClientSessionController,
	refreshClientSessionController,
	verifyClientAccessTokenController,
} = await import("./clientSession.controller.js");
const { createClientAccessTokenMiddleware } =
	await import("../middlewares/clientAccessToken.middleware.js");
const {
	CLIENT_TOKEN_AUDIENCE,
	CLIENT_TOKEN_ISSUER,
	hashRefreshToken,
	verifyClientAccessToken,
} = await import("../utils/clientSessionTokens.utils.js");
const { default: jwt } = await import("jsonwebtoken");
const { getClientOtpKeyPrefix } =
	await import("../utils/clientUserController.utils.js");
const {
	DeleteAccountSchema,
	LogoutSchema,
	UpdateEmailSchema,
	UpdatePasswordSchema,
	UpdateUsernameSchema,
	VerifyCurrentEmailSchema,
	VerifyUpdatePasswordSchema,
} = await import("../utils/zodSchemas.js");

const clientId = "tenant-a";
const userId = "64f000000000000000000001";
const password = "StrongPass1";

type TestUser = TenantUserRecord;

type TestSession = {
	_id: { toString(): string };
	clientId: string;
	userId: string;
	familyId: string;
	refreshHash: string;
	usedRefreshHashes: string[];
	userAgent: string;
	ip: string;
	expiresAt: Date;
};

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

function queryResult<T>(value: T | null) {
	const promise = Promise.resolve(value) as Promise<T | null> & {
		select: (fields?: string) => Promise<T | null>;
	};
	promise.select = () => Promise.resolve(value);
	return promise;
}

function sameId(left: unknown, right: unknown): boolean {
	const leftValue =
		typeof left === "object" && left !== null && "toString" in left
			? left.toString()
			: String(left);
	const rightValue =
		typeof right === "object" && right !== null && "toString" in right
			? right.toString()
			: String(right);
	return leftValue === rightValue;
}

function matchesSession(
	session: TestSession,
	filter: Record<string, unknown>,
): boolean {
	for (const [key, expected] of Object.entries(filter)) {
		if (
			key === "expiresAt" &&
			typeof expected === "object" &&
			expected !== null
		) {
			const greaterThan = (expected as { $gt?: Date }).$gt;
			if (greaterThan && session.expiresAt <= greaterThan) return false;
		} else if (key === "usedRefreshHashes") {
			if (!session.usedRefreshHashes.includes(String(expected))) return false;
		} else if (!sameId(session[key as keyof TestSession], expected)) {
			return false;
		}
	}
	return true;
}

function createSessionModel() {
	let session: TestSession | null = null;
	let nextId = 1;
	const model = {
		async create(data: Record<string, unknown>) {
			const id = `session-${nextId++}`;
			session = {
				...(data as Omit<TestSession, "_id">),
				_id: { toString: () => id },
			};
			return { _id: session._id };
		},
		findOne(filter: Record<string, unknown>) {
			const matched =
				session && matchesSession(session, filter) ? session : null;
			return queryResult(matched);
		},
		findOneAndUpdate(
			filter: Record<string, unknown>,
			update: {
				$set: Partial<TestSession>;
				$push?: { usedRefreshHashes?: { $each: string[]; $slice: number } };
			},
		) {
			return {
				select: async () => {
					if (!session || !matchesSession(session, filter)) return null;
					Object.assign(session, update.$set);
					// CSES-L1: service now uses $push with $each/$slice
					if (update.$push?.usedRefreshHashes) {
						const { $each, $slice } = update.$push.usedRefreshHashes;
						for (const hash of $each) {
							if (!session.usedRefreshHashes.includes(hash)) {
								session.usedRefreshHashes.push(hash);
							}
						}
						// Apply slice (keep last N entries)
						if ($slice < 0 && session.usedRefreshHashes.length > -$slice) {
							session.usedRefreshHashes =
								session.usedRefreshHashes.slice($slice);
						}
					}
					return session;
				},
			};
		},
		async deleteMany(filter: Record<string, unknown>) {
			if (session && matchesSession(session, filter)) session = null;
			return { deletedCount: session ? 0 : 1 };
		},
		async deleteOne(filter: Record<string, unknown>) {
			if (session && matchesSession(session, filter)) session = null;
			return { deletedCount: session ? 0 : 1 };
		},
		get current() {
			return session;
		},
	};
	return {
		model: model as unknown as ClientSessionStaticMethods,
		get current() {
			return session;
		},
	};
}

async function createTestUser(): Promise<TestUser> {
	return {
		_id: userId,
		clientId,
		email: "person@example.com",
		username: "person",
		passwordHash: await bcrypt.hash(password, 4),
		authProvider: "email",
		emailVerified: true,
		role: "user",
		status: "active",
		profile: {},
		twoFactorEnabled: false,
		failedLoginAttempts: 0,
		isDeleted: false,
		createdAt: new Date(),
		updatedAt: new Date(),
	};
}

function createUserModel(user: TestUser) {
	return {
		findByEmail: async () => user,
		findById: async (_clientId: string, requestedId: string) =>
			requestedId === user._id ? user : null,
		updateUser: async (
			_clientId: string,
			_requestedId: string,
			mutation: {
				set?: Record<string, unknown>;
				unset?: string[];
				increment?: { failedLoginAttempts?: number };
			},
		) => {
			Object.assign(user, mutation.set);
			if (mutation.increment?.failedLoginAttempts) {
				user.failedLoginAttempts += mutation.increment.failedLoginAttempts;
			}
			for (const field of mutation.unset ?? []) {
				delete (user as unknown as Record<string, unknown>)[field];
			}
			return user;
		},
	} as unknown as TenantStore;
}

async function loginTestUser(
	user: TestUser,
	userModel: TenantStore,
	sessionModel: ClientSessionStaticMethods,
) {
	const responseState = createResponse();
	await loginController(
		{
			apiOwnerId: clientId,
			body: { email: user.email, password },
			ip: "127.0.0.1",
			get: () => "phase8-test-agent",
		} as unknown as Request,
		responseState.response,
		() => {},
		userModel,
		sessionModel,
	);
	return responseState;
}

test("login issues a tenant-scoped JWT and hashed opaque refresh session", async () => {
	const user = await createTestUser();
	const sessionState = createSessionModel();
	const userModel = createUserModel(user);
	const responseState = await loginTestUser(
		user,
		userModel,
		sessionState.model,
	);
	const responseBody = responseState.body as {
		data: {
			user: { id: string };
			accessToken: string;
			refreshToken: string;
			expiresIn: number;
		};
	};

	assert.equal(responseState.statusCode, 200);
	assert.equal(responseBody.data.user.id, userId);
	assert.equal(responseBody.data.expiresIn, 900);
	const claims = verifyClientAccessToken(responseBody.data.accessToken);
	assert.equal(claims?.cid, clientId);
	assert.equal(claims?.sub, userId);
	const jwtPayload = jwt.decode(responseBody.data.accessToken) as {
		iss: string;
		aud: string;
		jti: string;
		exp: number;
	};
	assert.equal(jwtPayload.iss, CLIENT_TOKEN_ISSUER);
	assert.equal(jwtPayload.aud, CLIENT_TOKEN_AUDIENCE);
	assert.ok(jwtPayload.jti);
	assert.ok(jwtPayload.exp);
	assert.equal(
		sessionState.current?.refreshHash,
		hashRefreshToken(responseBody.data.refreshToken),
	);
	assert.equal(
		sessionState.current?.refreshHash.includes(responseBody.data.refreshToken),
		false,
	);
	assert.equal(responseBody.data.refreshToken.includes("."), true);
});

test("refresh rotates once and reuse revokes the token family", async () => {
	const user = await createTestUser();
	const sessionState = createSessionModel();
	const userModel = createUserModel(user);
	const login = await loginTestUser(user, userModel, sessionState.model);
	const loginBody = login.body as { data: { refreshToken: string } };

	const refreshResponse = createResponse();
	await refreshClientSessionController(
		{
			apiOwnerId: clientId,
			body: { refreshToken: loginBody.data.refreshToken },
			ip: "127.0.0.1",
			get: () => "phase8-test-agent",
		} as unknown as Request,
		refreshResponse.response,
		() => {},
		userModel,
		sessionState.model,
	);
	const rotatedBody = refreshResponse.body as {
		data: { accessToken: string; refreshToken: string };
	};

	assert.equal(refreshResponse.statusCode, 200);
	assert.notEqual(rotatedBody.data.refreshToken, loginBody.data.refreshToken);

	const reusedResponse = createResponse();
	await refreshClientSessionController(
		{
			apiOwnerId: clientId,
			body: { refreshToken: loginBody.data.refreshToken },
			ip: "127.0.0.1",
			get: () => "phase8-test-agent",
		} as unknown as Request,
		reusedResponse.response,
		() => {},
		userModel,
		sessionState.model,
	);

	assert.equal(reusedResponse.statusCode, 401);
	assert.equal(sessionState.current, null);
});

test("refresh with a non-current token for a known family revokes that family", async () => {
	const user = await createTestUser();
	const sessionState = createSessionModel();
	const userModel = createUserModel(user);
	const login = await loginTestUser(user, userModel, sessionState.model);
	const loginBody = login.body as { data: { refreshToken: string } };
	const familyId = loginBody.data.refreshToken.split(".")[0];
	const invalidTokenForKnownFamily = `${familyId}.${"A".repeat(43)}`;

	const responseState = createResponse();
	await refreshClientSessionController(
		{
			apiOwnerId: clientId,
			body: { refreshToken: invalidTokenForKnownFamily },
			ip: "127.0.0.1",
			get: () => "phase8-test-agent",
		} as unknown as Request,
		responseState.response,
		() => {},
		userModel,
		sessionState.model,
	);

	assert.equal(responseState.statusCode, 401);
	assert.equal(sessionState.current, null);
});

test("verify reports session activity and tenant-B rejects a tenant-A bearer token", async () => {
	const user = await createTestUser();
	const sessionState = createSessionModel();
	const userModel = createUserModel(user);
	const login = await loginTestUser(user, userModel, sessionState.model);
	const loginBody = login.body as { data: { accessToken: string } };

	const activeResponse = createResponse();
	await verifyClientAccessTokenController(
		{
			apiOwnerId: clientId,
			body: { accessToken: loginBody.data.accessToken },
		} as unknown as Request,
		activeResponse.response,
		() => {},
		sessionState.model,
	);
	assert.equal(
		(activeResponse.body as { data: { active: boolean } }).data.active,
		true,
	);

	const crossTenantResponse = createResponse();
	let nextCalled = false;
	await createClientAccessTokenMiddleware(sessionState.model)(
		{
			apiOwnerId: "tenant-b",
			get: () => `Bearer ${loginBody.data.accessToken}`,
		} as unknown as Request,
		crossTenantResponse.response,
		() => {
			nextCalled = true;
		},
	);
	assert.equal(crossTenantResponse.statusCode, 403);
	assert.equal(nextCalled, false);

	const introspectionResponse = createResponse();
	await verifyClientAccessTokenController(
		{
			apiOwnerId: "tenant-b",
			body: { accessToken: loginBody.data.accessToken },
		} as unknown as Request,
		introspectionResponse.response,
		() => {},
		sessionState.model,
	);
	assert.equal(
		(introspectionResponse.body as { data: { active: boolean } }).data.active,
		false,
	);
});

test("logout revokes the authenticated session and its access token", async () => {
	const user = await createTestUser();
	const sessionState = createSessionModel();
	const userModel = createUserModel(user);
	const login = await loginTestUser(user, userModel, sessionState.model);
	const loginBody = login.body as {
		data: { accessToken: string; refreshToken: string };
	};
	const claims = verifyClientAccessToken(loginBody.data.accessToken);
	assert.ok(claims);

	const logoutResponse = createResponse();
	await logoutClientSessionController(
		{
			apiOwnerId: clientId,
			clientUserId: userId,
			clientSessionId: claims.sid,
			clientSessionFamilyId: sessionState.current!.familyId,
			body: { refreshToken: loginBody.data.refreshToken },
		} as unknown as Request,
		logoutResponse.response,
		() => {},
		sessionState.model,
	);

	assert.equal(logoutResponse.statusCode, 200);
	assert.equal(sessionState.current, null);

	const verifyResponse = createResponse();
	await verifyClientAccessTokenController(
		{
			apiOwnerId: clientId,
			body: { accessToken: loginBody.data.accessToken },
		} as unknown as Request,
		verifyResponse.response,
		() => {},
		sessionState.model,
	);
	assert.equal(
		(verifyResponse.body as { data: { active: boolean } }).data.active,
		false,
	);
});

test("account deletion revokes the authenticated user's sessions", async () => {
	const user = await createTestUser();
	const sessionState = createSessionModel();
	const userModel = createUserModel(user);
	await loginTestUser(user, userModel, sessionState.model);
	assert.ok(sessionState.current);

	const deleteResponse = createResponse();
	await deleteAccountController(
		{
			apiOwnerId: clientId,
			clientUserId: userId,
			body: { password },
		} as unknown as Request,
		deleteResponse.response,
		() => {},
		userModel,
		sessionState.model,
	);

	assert.equal(deleteResponse.statusCode, 200);
	assert.equal(sessionState.current, null);
});

test("OTP storage prefixes are isolated by tenant", () => {
	assert.equal(getClientOtpKeyPrefix("tenant-a"), "client:otp:tenant-a:");
	assert.notEqual(
		getClientOtpKeyPrefix("tenant-a"),
		getClientOtpKeyPrefix("tenant-b"),
	);
});

test("authenticated client actions reject caller-supplied user IDs", () => {
	assert.equal(
		UpdatePasswordSchema.safeParse({ oldPassword: password, docId: userId })
			.success,
		false,
	);
	assert.equal(
		UpdateUsernameSchema.safeParse({ newUsername: "new_name", docId: userId })
			.success,
		false,
	);
	assert.equal(
		UpdateEmailSchema.safeParse({
			password,
			newEmail: "new@example.com",
			docId: userId,
		}).success,
		false,
	);
	assert.equal(
		DeleteAccountSchema.safeParse({ password, docId: userId }).success,
		false,
	);
	assert.equal(
		VerifyCurrentEmailSchema.safeParse({ otp: "123456", docId: userId })
			.success,
		false,
	);
	assert.equal(
		VerifyUpdatePasswordSchema.safeParse({
			otp: "123456",
			newPassword: password,
			docId: userId,
		}).success,
		false,
	);
	assert.equal(LogoutSchema.safeParse({ Id: userId }).success, false);
});
