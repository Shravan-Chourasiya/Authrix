import assert from "node:assert/strict";
import test from "node:test";
import type { Connection } from "mongoose";
import type { SubscriptionStaticMethods } from "../../../types/mongoModels/subscription.type.js";
import type { UserStaticMethods } from "../../../types/mongoModels/user.type.js";
import type {
	ClientUser,
	ClientUserStaticMethods,
} from "../types/userMongo.type.js";
import type {
	TenantStore,
	TenantUserRecord,
} from "../types/tenantStore.type.js";

Object.assign(process.env, {
	PORT: process.env.PORT || "3000",
	BASE_URL: process.env.BASE_URL || "http://localhost:3000",
	MONGO_URI: process.env.MONGO_URI || "mongodb://localhost/test",
	DB_NAME: process.env.DB_NAME || "authrix_test",
	CLIENT_MONGO_DB_URI:
		process.env.CLIENT_MONGO_DB_URI || "mongodb://localhost/test",
	CLIENT_DB_NAME: process.env.CLIENT_DB_NAME || "authrix_clients_test",
	REFRESH_TOKEN_JWT_SECRET:
		process.env.REFRESH_TOKEN_JWT_SECRET || "phase11-test-refresh-secret",
	ACCESS_TOKEN_JWT_SECRET:
		process.env.ACCESS_TOKEN_JWT_SECRET || "phase11-test-access-secret",
	CLIENT_JWT_SECRET:
		process.env.CLIENT_JWT_SECRET || "phase11-test-client-secret",
	TEMPORARY_JWT_SECRET:
		process.env.TEMPORARY_JWT_SECRET || "phase11-test-temporary-secret",
	NODE_ENV: process.env.NODE_ENV || "test",
	GMAIL_USER_EMAIL: process.env.GMAIL_USER_EMAIL || "test@example.com",
	GMAIL_REFRESH_TOKEN: process.env.GMAIL_REFRESH_TOKEN || "test-refresh-token",
	GMAIL_CLIENT_ID: process.env.GMAIL_CLIENT_ID || "test-client-id",
	GMAIL_CLIENT_SECRET: process.env.GMAIL_CLIENT_SECRET || "test-client-secret",
	TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID || "test-account-sid",
	TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN || "test-auth-token",
	TWILIO_PHONE_NUMBER: process.env.TWILIO_PHONE_NUMBER || "+10000000000",
	OTP_SALT: process.env.OTP_SALT || "phase11-test-otp-salt",
	API_BASE_URL: process.env.API_BASE_URL || "/api/v1/auth",
	ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || "http://localhost:5173",
	CLOUDINARY_URL: process.env.CLOUDINARY_URL || "cloudinary://test:test@test",
	RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || "rzp_test_phase11",
	RAZORPAY_KEY_SECRET:
		process.env.RAZORPAY_KEY_SECRET || "phase11-test-razorpay-key-secret",
	RAZORPAY_WEBHOOK_SECRET:
		process.env.RAZORPAY_WEBHOOK_SECRET || "phase11-test-webhook-secret",
	TOTP_ENC_KEY:
		process.env.TOTP_ENC_KEY || Buffer.alloc(32, 3).toString("base64"),
	API_KEY_PEPPER: process.env.API_KEY_PEPPER || "a".repeat(64),
});
const { createTenantStoreResolver } =
	await import("../services/tenantStoreResolver.service.js");
const { default: mongoose } = await import("mongoose");
const { initClientUserModel } = await import("../schemas/userMongo.schema.js");
const { DedicatedMongoStore, getDedicatedCollectionName, SharedMongoStore } =
	await import("./mongoTenantStore.js");
const { testTenantPostgresConnection, TenantPostgresPoolCache } =
	await import("./postgresTenantStore.js");

type Filter = Record<string, unknown>;

function readPath(value: Record<string, unknown>, path: string): unknown {
	return path.split(".").reduce<unknown>((current, key) => {
		if (typeof current !== "object" || current === null) return undefined;
		return (current as Record<string, unknown>)[key];
	}, value);
}

function matches(row: TenantUserRecord, filter: Filter): boolean {
	for (const [field, expected] of Object.entries(filter)) {
		const actual = readPath(row, field);
		if (
			typeof expected === "object" &&
			expected !== null &&
			"$gt" in expected
		) {
			if (String(actual) <= String((expected as { $gt: unknown }).$gt)) {
				return false;
			}
		} else if (!Object.is(actual, expected)) {
			return false;
		}
	}
	return true;
}

class MemoryDocument {
	constructor(private readonly row: TenantUserRecord) {}

	get _id() {
		return this.row._id;
	}

	toObject() {
		return { ...this.row, profile: { ...this.row.profile } };
	}
}

class MemoryQuery<T> {
	private maxResults = Number.POSITIVE_INFINITY;

	constructor(private readonly executeQuery: () => T[]) {}

	select() {
		return this;
	}

	sort() {
		return this;
	}

	limit(limit: number) {
		this.maxResults = limit;
		return this;
	}

	async exec(): Promise<T | T[] | null> {
		const result = this.executeQuery().slice(0, this.maxResults);
		if (Number.isFinite(this.maxResults)) return result;
		return result[0] ?? null;
	}
}

class MemoryClientUserModel {
	private static nextId = 1;
	readonly modelName: string;
	private readonly rows = new Map<string, TenantUserRecord>();

	constructor(
		modelName: string,
		readonly collectionName: string,
	) {
		this.modelName = modelName;
	}

	async create(
		input: Partial<ClientUser> & { clientId: string; email: string },
	) {
		const id = (MemoryClientUserModel.nextId++).toString(16).padStart(24, "0");
		const now = new Date();
		const row = {
			_id: id,
			authProvider: input.authProvider ?? "email",
			emailVerified: input.emailVerified ?? false,
			profile: input.profile ?? {},
			role: input.role ?? "user",
			status: input.status ?? "pending",
			twoFactorEnabled: input.twoFactorEnabled ?? false,
			failedLoginAttempts: input.failedLoginAttempts ?? 0,
			isDeleted: input.isDeleted ?? false,
			createdAt: now,
			updatedAt: now,
			...input,
		} as TenantUserRecord;
		this.rows.set(id, row);
		return new MemoryDocument(row);
	}

	findOne(filter: Filter) {
		return new MemoryQuery(() => {
			const row = [...this.rows.values()].find((candidate) =>
				matches(candidate, filter),
			);
			return row ? [new MemoryDocument(row)] : [];
		});
	}

	findOneAndUpdate(
		filter: Filter,
		update: {
			$set?: Record<string, unknown>;
			$unset?: Record<string, unknown>;
			$inc?: Record<string, number>;
		},
	) {
		return new MemoryQuery(() => {
			const row = [...this.rows.values()].find((candidate) =>
				matches(candidate, filter),
			);
			if (!row) return [];
			for (const [field, value] of Object.entries(update.$set ?? {})) {
				this.writePath(row, field, value);
			}
			for (const field of Object.keys(update.$unset ?? {})) {
				this.writePath(row, field, undefined);
			}
			for (const [field, value] of Object.entries(update.$inc ?? {})) {
				const current = readPath(row, field);
				this.writePath(
					row,
					field,
					(typeof current === "number" ? current : 0) + value,
				);
			}
			row.updatedAt = new Date();
			return [new MemoryDocument(row)];
		});
	}

	find(filter: Filter) {
		return new MemoryQuery(() =>
			[...this.rows.values()]
				.filter((row) => matches(row, filter))
				.sort((left, right) => left._id.localeCompare(right._id))
				.map((row) => new MemoryDocument(row)),
		);
	}

	async deleteOne(filter: Filter) {
		const row = [...this.rows.values()].find((candidate) =>
			matches(candidate, filter),
		);
		if (row) this.rows.delete(row._id);
		return { deletedCount: row ? 1 : 0 };
	}

	countDocuments(filter: Filter) {
		return new MemoryQuery(() => [
			[...this.rows.values()].filter((row) => matches(row, filter)).length,
		]);
	}

	async emailExists(clientId: string, email: string) {
		return [...this.rows.values()].some(
			(row) =>
				row.clientId === clientId && row.email === email.toLowerCase().trim(),
		);
	}

	private writePath(row: TenantUserRecord, path: string, value: unknown) {
		const parts = path.split(".");
		let target: Record<string, unknown> = row;
		for (const part of parts.slice(0, -1)) {
			const nested = target[part];
			if (typeof nested !== "object" || nested === null) {
				target[part] = {};
			}
			target = target[part] as Record<string, unknown>;
		}
		const last = parts[parts.length - 1];
		if (last) {
			if (value === undefined) delete target[last];
			else target[last] = value;
		}
	}
}

class MemoryConnection {
	readonly models = new Map<string, MemoryClientUserModel>();
	readonly collections: string[] = [];

	model(modelName: string, _schema: unknown, collectionName: string) {
		this.collections.push(collectionName);
		const model = new MemoryClientUserModel(modelName, collectionName);
		this.models.set(modelName, model);
		return model;
	}

	deleteModel(modelName: string) {
		this.models.delete(modelName);
	}
}

function makeSharedStore(): TenantStore {
	const model = new MemoryClientUserModel(
		"ClientUser",
		"client_users",
	) as unknown as ClientUserStaticMethods;
	return new SharedMongoStore(model);
}

function makeDedicatedStore() {
	const connection = new MemoryConnection();
	const store = new DedicatedMongoStore(connection as unknown as Connection, 4);
	return { store, connection };
}

async function assertTenantStoreContract(store: TenantStore) {
	const tenantA = "a".repeat(24);
	const tenantB = "b".repeat(24);
	const userA = await store.createUser(tenantA, {
		email: "person@example.com",
		profile: { firstName: "A" },
	});
	const userB = await store.createUser(tenantB, {
		email: "person@example.com",
		profile: { firstName: "B" },
	});

	assert.equal(
		(await store.findByEmail(tenantA, "PERSON@example.com"))?._id,
		userA._id,
	);
	assert.equal(
		(await store.findByEmail(tenantB, "person@example.com"))?._id,
		userB._id,
	);
	assert.equal(await store.findById(tenantB, userA._id), null);
	assert.equal(await store.countUsers(tenantA), 1);
	assert.equal(await store.emailExists(tenantB, "person@example.com"), true);

	const updated = await store.updateUser(tenantA, userA._id, {
		set: { status: "active", "profile.firstName": "Updated" },
	});
	assert.equal(updated?.status, "active");
	assert.equal(updated?.profile.firstName, "Updated");

	const page = await store.listUsers({ clientId: tenantA, limit: 1 });
	assert.equal(page.items.length, 1);
	assert.equal(page.items[0]?._id, userA._id);
	assert.equal(page.nextCursor, null);

	assert.equal(await store.deleteUser(tenantA, userA._id), true);
	assert.equal(await store.countUsers(tenantA), 0);
	assert.equal(await store.countUsers(tenantB), 1);
}

test("shared Mongo store preserves the tenant-scoped store contract", async () => {
	await assertTenantStoreContract(makeSharedStore());
});

test("dedicated Mongo store preserves the tenant-scoped store contract", async () => {
	const { store, connection } = makeDedicatedStore();
	await assertTenantStoreContract(store);
	assert.deepEqual(connection.collections.slice(0, 2), [
		getDedicatedCollectionName("a".repeat(24)),
		getDedicatedCollectionName("b".repeat(24)),
	]);
});

test("dedicated collection names are restricted to safe identifiers", () => {
	assert.match(getDedicatedCollectionName("abc123"), /^[a-z0-9_]+$/);
	assert.throws(() => getDedicatedCollectionName("tenant-a"), /Invalid tenant/);
});

test("client user model factory binds the requested dedicated collection", async () => {
	const connection = mongoose.createConnection();
	try {
		const model = initClientUserModel(
			connection,
			"authrix_client_abc123",
			"TenantClientUser_abc123",
		);
		assert.equal(model.collection.collectionName, "authrix_client_abc123");
	} finally {
		await connection.close();
	}
});

test("tenant resolver maps free to shared and paid fallback plans to dedicated Mongo", async () => {
	const dedicatedMongoStore = makeDedicatedStore().store;
	const subscriptions = new Map([
		["basic-owner", { subscriptionType: "Basic" }],
		["pro-owner", { subscriptionType: "Pro" }],
	]);
	const subscriptionModel = {
		findOne(filter: { userId: string }) {
			return {
				sort() {
					return this;
				},
				exec: async () => subscriptions.get(filter.userId) ?? null,
			};
		},
	} as unknown as SubscriptionStaticMethods;
	const userModel = {
		findById() {
			return {
				select() {
					return this;
				},
				exec: async () => null,
			};
		},
	} as unknown as UserStaticMethods;
	const resolver = createTenantStoreResolver({
		clientUserModel: new MemoryClientUserModel(
			"ClientUser",
			"client_users",
		) as unknown as ClientUserStaticMethods,
		userModel,
		subscriptionModel,
		dedicatedMongoStore,
		postgresPoolCache: new TenantPostgresPoolCache(),
	});

	assert.ok((await resolver("free-owner")) instanceof SharedMongoStore);
	assert.equal(await resolver("basic-owner"), dedicatedMongoStore);
	assert.equal(await resolver("pro-owner"), dedicatedMongoStore);
});

test("PostgreSQL connection test rejects non-PostgreSQL protocols before connecting", async () => {
	await assert.rejects(
		testTenantPostgresConnection("mysql://user:pass@example.com/database"),
		/PostgreSQL/,
	);
});
