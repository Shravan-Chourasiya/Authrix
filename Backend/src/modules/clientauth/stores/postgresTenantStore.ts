import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isIPv4 } from "node:net";
import mongoose from "mongoose";
import { and, asc, count, eq, gt, isNull, sql, type SQL } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { type PgUpdateSetSource } from "drizzle-orm/pg-core";
import { Pool, type PoolConfig } from "pg";
import { logger } from "../../../utils/logger.utils.js";
import { clientUsers } from "../schemas/clientUserPostgres.schema.js";
import type { ClientUser } from "../types/userMongo.type.js";
import type {
	NewTenantUser,
	TenantStore,
	TenantUserLookupOptions,
	TenantUserMatch,
	TenantUserMutation,
	TenantUserPage,
	TenantUserRecord,
} from "../types/tenantStore.type.js";

function getTenantMigrationsFolder(): string {
	const migrationsFolder = [
		new URL("../../../../migrations/tenant", import.meta.url),
		new URL("../../../../../migrations/tenant", import.meta.url),
	]
		.map((url) => fileURLToPath(url))
		.find((path) => existsSync(path));
	if (!migrationsFolder) {
		throw new Error("Tenant PostgreSQL migrations directory is missing");
	}
	return migrationsFolder;
}
const TENANT_MIGRATIONS_FOLDER = getTenantMigrationsFolder();
const TENANT_POOL_MAX_CONNECTIONS = 5;
const TENANT_POOL_IDLE_TIMEOUT_MS = 30_000;
const TENANT_POOL_CONNECTION_TIMEOUT_MS = 5_000;
const MAX_CACHED_TENANT_POOLS = 10;

function isPublicIPv4(address: string): boolean {
	if (!isIPv4(address)) return false;
	const [first, second, third] = address.split(".").map(Number);
	if (first === undefined || second === undefined || third === undefined) {
		return false;
	}

	return !(
		first === 0 ||
		first === 10 ||
		first === 127 ||
		first >= 224 ||
		(first === 100 && second >= 64 && second <= 127) ||
		(first === 169 && second === 254) ||
		(first === 172 && second >= 16 && second <= 31) ||
		(first === 192 && (second === 0 || second === 2 || second === 168)) ||
		(first === 198 && (second === 18 || second === 19 || second === 51)) ||
		(first === 203 && second === 0 && third === 113)
	);
}

export async function getSafePoolConfig(
	connectionString: string,
	max: number,
	resolver: typeof lookup = lookup,
): Promise<PoolConfig> {
	let parsed: URL;
	try {
		parsed = new URL(connectionString);
	} catch {
		throw new Error("PostgreSQL connection string is invalid");
	}

	// Reject non-postgres protocols
	if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
		throw new Error(
			"A PostgreSQL URL with postgres:// or postgresql:// is required",
		);
	}

	// Reject missing components
	if (!parsed.hostname) {
		throw new Error("PostgreSQL connection URL must include a hostname");
	}
	if (!parsed.username) {
		throw new Error("PostgreSQL connection URL must include a username");
	}
	if (!parsed.password) {
		throw new Error("PostgreSQL connection URL must include a password");
	}
	if (!parsed.pathname || parsed.pathname === "/") {
		throw new Error("PostgreSQL connection URL must include a database name");
	}

	// Reject any query parameters or hash — these can override pg behavior (SSRF)
	if (parsed.search) {
		throw new Error("Connection URL must not contain query parameters");
	}
	if (parsed.hash) {
		throw new Error("Connection URL must not contain a hash fragment");
	}

	// Port validation: default 5432; reject low ports (privileged) except 5432
	const port = parsed.port ? Number(parsed.port) : 5432;
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error("PostgreSQL connection URL contains an invalid port");
	}
	if (port < 1024 && port !== 5432) {
		throw new Error(
			"PostgreSQL connection URL port must be >= 1024 (or exactly 5432)",
		);
	}

	// DNS resolution — check ALL returned addresses are public IPv4
	const addresses = await resolver(parsed.hostname, {
		all: true,
		verbatim: true,
	});
	if (
		addresses.length === 0 ||
		addresses.some((entry) => !isPublicIPv4(entry.address))
	) {
		throw new Error(
			"PostgreSQL host must resolve only to public IPv4 addresses",
		);
	}

	// Return explicit fields only — NO connectionString key
	return {
		host: addresses[0]!.address,
		port,
		user: decodeURIComponent(parsed.username),
		password: decodeURIComponent(parsed.password),
		database: decodeURIComponent(parsed.pathname.slice(1)),
		ssl: {
			rejectUnauthorized: true,
			servername: parsed.hostname,
		},
		max,
		idleTimeoutMillis: TENANT_POOL_IDLE_TIMEOUT_MS,
		connectionTimeoutMillis: TENANT_POOL_CONNECTION_TIMEOUT_MS,
	};
}

export async function testTenantPostgresConnection(
	connectionString: string,
	resolver: typeof lookup = lookup,
): Promise<void> {
	const pool = new Pool(await getSafePoolConfig(connectionString, 1, resolver));
	try {
		await pool.query("SELECT 1");
	} finally {
		await pool.end();
	}
}

function validateString(value: unknown, field: string): string {
	if (typeof value !== "string") {
		throw new TypeError(`Invalid ${field} value for tenant user`);
	}
	return value;
}

function validateDate(value: unknown, field: string): Date | null {
	if (value === null) return null;
	if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
		throw new TypeError(`Invalid ${field} value for tenant user`);
	}
	return value;
}

function assignUpdateField(
	updates: PgUpdateSetSource<typeof clientUsers>,
	field: string,
	value: unknown,
): void {
	switch (field) {
		case "email":
			updates.email = validateString(value, field);
			return;
		case "username":
			updates.username = value === null ? null : validateString(value, field);
			return;
		case "passwordHash":
			updates.passwordHash =
				value === null ? null : validateString(value, field);
			return;
		case "lastPassword":
			updates.lastPassword =
				value === null ? null : validateString(value, field);
			return;
		case "lastPasswordChangedAt":
			updates.lastPasswordChangedAt = validateDate(value, field);
			return;
		case "authProvider":
			if (
				value !== "email" &&
				value !== "google" &&
				value !== "github" &&
				value !== "facebook" &&
				value !== "apple"
			) {
				throw new TypeError(`Invalid ${field} value for tenant user`);
			}
			updates.authProvider = value;
			return;
		case "authProviderId":
			updates.authProviderId =
				value === null ? null : validateString(value, field);
			return;
		case "emailVerified":
			if (typeof value !== "boolean") {
				throw new TypeError(`Invalid ${field} value for tenant user`);
			}
			updates.emailVerified = value;
			return;
		case "verifiedAt":
			updates.verifiedAt = validateDate(value, field);
			return;
		case "role":
			if (value !== "admin" && value !== "moderator" && value !== "user") {
				throw new TypeError(`Invalid ${field} value for tenant user`);
			}
			updates.role = value;
			return;
		case "status":
			if (
				value !== "active" &&
				value !== "inactive" &&
				value !== "suspended" &&
				value !== "pending" &&
				value !== "deleted" &&
				value !== "blacklisted"
			) {
				throw new TypeError(`Invalid ${field} value for tenant user`);
			}
			updates.status = value;
			return;
		case "twoFactorEnabled":
		case "isDeleted":
			if (typeof value !== "boolean") {
				throw new TypeError(`Invalid ${field} value for tenant user`);
			}
			if (field === "twoFactorEnabled") updates.twoFactorEnabled = value;
			else updates.isDeleted = value;
			return;
		case "twoFactorSecret":
			updates.twoFactorSecret =
				value === null ? null : validateString(value, field);
			return;
		case "lastLoginAt":
			updates.lastLoginAt = validateDate(value, field);
			return;
		case "lastLoginIp":
			updates.lastLoginIp =
				value === null ? null : validateString(value, field);
			return;
		case "lastActiveAt":
			updates.lastActiveAt = validateDate(value, field);
			return;
		case "failedLoginAttempts":
			if (typeof value !== "number" || !Number.isInteger(value)) {
				throw new TypeError(`Invalid ${field} value for tenant user`);
			}
			updates.failedLoginAttempts = value;
			return;
		case "accountLockedUntil":
			updates.accountLockedUntil = validateDate(value, field);
			return;
		case "lastFailedLoginAt":
			updates.lastFailedLoginAt = validateDate(value, field);
			return;
		case "deletedAt":
			updates.deletedAt = validateDate(value, field);
			return;
		case "scheduledDeletionAt":
			updates.scheduledDeletionAt = validateDate(value, field);
			return;
		case "blackListReason":
			updates.blackListReason =
				value === null ? null : validateString(value, field);
			return;
		case "blackListedAt":
			updates.blackListedAt = validateDate(value, field);
			return;
		case "profile.firstName":
			updates.firstName = value === null ? null : validateString(value, field);
			return;
		case "profile.lastName":
			updates.lastName = value === null ? null : validateString(value, field);
			return;
		case "profile.avatarUrl":
			updates.avatarUrl = value === null ? null : validateString(value, field);
			return;
		case "profile.bio":
			updates.bio = value === null ? null : validateString(value, field);
			return;
		case "profile.dateOfBirth":
			updates.dateOfBirth = validateDate(value, field);
			return;
		case "profile.phoneNumber":
			updates.phoneNumber =
				value === null ? null : validateString(value, field);
			return;
		default:
			throw new Error(`Unsupported tenant user field: ${field}`);
	}
}

function mapPostgresUser(
	row: typeof clientUsers.$inferSelect,
	options?: TenantUserLookupOptions,
): TenantUserRecord {
	return {
		_id: row.id,
		clientId: row.clientId,
		email: row.email,
		...(row.username !== null && { username: row.username }),
		...(options?.includeSecrets &&
			row.passwordHash !== null && { passwordHash: row.passwordHash }),
		...(options?.includeSecrets &&
			row.lastPassword !== null && { lastPassword: row.lastPassword }),
		...(row.lastPasswordChangedAt !== null && {
			lastPasswordChangedAt: row.lastPasswordChangedAt,
		}),
		authProvider: row.authProvider,
		...(row.authProviderId !== null && { authProviderId: row.authProviderId }),
		emailVerified: row.emailVerified,
		...(row.verifiedAt !== null && { verifiedAt: row.verifiedAt }),
		profile: {
			...(row.firstName !== null && { firstName: row.firstName }),
			...(row.lastName !== null && { lastName: row.lastName }),
			...(row.avatarUrl !== null && { avatarUrl: row.avatarUrl }),
			...(row.bio !== null && { bio: row.bio }),
			...(row.dateOfBirth !== null && { dateOfBirth: row.dateOfBirth }),
			...(row.phoneNumber !== null && { phoneNumber: row.phoneNumber }),
		},
		role: row.role,
		status: row.status,
		twoFactorEnabled: row.twoFactorEnabled,
		...(options?.includeSecrets &&
			row.twoFactorSecret !== null && {
				twoFactorSecret: row.twoFactorSecret,
			}),
		...(row.lastLoginAt !== null && { lastLoginAt: row.lastLoginAt }),
		...(row.lastLoginIp !== null && { lastLoginIp: row.lastLoginIp }),
		...(row.lastActiveAt !== null && { lastActiveAt: row.lastActiveAt }),
		failedLoginAttempts: row.failedLoginAttempts,
		...(row.accountLockedUntil !== null && {
			accountLockedUntil: row.accountLockedUntil,
		}),
		...(row.lastFailedLoginAt !== null && {
			lastFailedLoginAt: row.lastFailedLoginAt,
		}),
		isDeleted: row.isDeleted,
		...(row.deletedAt !== null && { deletedAt: row.deletedAt }),
		...(row.scheduledDeletionAt !== null && {
			scheduledDeletionAt: row.scheduledDeletionAt,
		}),
		...(row.blackListReason !== null && {
			blackListReason: row.blackListReason,
		}),
		...(row.blackListedAt !== null && { blackListedAt: row.blackListedAt }),
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

function matchConditions(
	clientId: string,
	userId: string,
	match?: TenantUserMatch,
): SQL[] {
	const conditions: SQL[] = [
		eq(clientUsers.clientId, clientId),
		eq(clientUsers.id, userId),
	];
	if (match?.status !== undefined) {
		conditions.push(eq(clientUsers.status, match.status));
	}
	if (match?.emailVerified !== undefined) {
		conditions.push(eq(clientUsers.emailVerified, match.emailVerified));
	}
	if (match?.isDeleted !== undefined) {
		conditions.push(eq(clientUsers.isDeleted, match.isDeleted));
	}
	if (match?.passwordHash !== undefined) {
		conditions.push(
			match.passwordHash === null
				? isNull(clientUsers.passwordHash)
				: eq(clientUsers.passwordHash, match.passwordHash),
		);
	}
	return conditions;
}

export class PostgresTenantStore implements TenantStore {
	private migrationPromise: Promise<void> | undefined;
	private readonly db: NodePgDatabase<{ clientUsers: typeof clientUsers }>;

	constructor(private readonly pool: Pool) {
		this.db = drizzle({ client: pool, schema: { clientUsers } });
	}

	private async ensureMigrations(): Promise<void> {
		if (!this.migrationPromise) {
			this.migrationPromise = migrate(this.db, {
				migrationsFolder: TENANT_MIGRATIONS_FOLDER,
			})
				.then(() => undefined)
				.catch((error: unknown) => {
					this.migrationPromise = undefined;
					throw error;
				});
		}
		await this.migrationPromise;
	}

	async createUser(
		clientId: string,
		user: NewTenantUser,
	): Promise<TenantUserRecord> {
		await this.ensureMigrations();
		const profile = user.profile ?? {};
		const [created] = await this.db
			.insert(clientUsers)
			.values({
				id: new mongoose.Types.ObjectId().toString(),
				clientId,
				email: user.email.toLowerCase().trim(),
				username: user.username ?? null,
				passwordHash: user.passwordHash ?? null,
				lastPassword: user.lastPassword ?? null,
				lastPasswordChangedAt: user.lastPasswordChangedAt ?? null,
				authProvider: user.authProvider ?? "email",
				authProviderId: user.authProviderId ?? null,
				emailVerified: user.emailVerified ?? false,
				verifiedAt: user.verifiedAt ?? null,
				firstName: profile.firstName ?? null,
				lastName: profile.lastName ?? null,
				avatarUrl: profile.avatarUrl ?? null,
				bio: profile.bio ?? null,
				dateOfBirth: profile.dateOfBirth ?? null,
				phoneNumber: profile.phoneNumber ?? null,
				role: user.role ?? "user",
				status: user.status ?? "pending",
				twoFactorEnabled: user.twoFactorEnabled ?? false,
				twoFactorSecret: user.twoFactorSecret ?? null,
				lastLoginAt: user.lastLoginAt ?? null,
				lastLoginIp: user.lastLoginIp ?? null,
				lastActiveAt: user.lastActiveAt ?? null,
				failedLoginAttempts: user.failedLoginAttempts ?? 0,
				accountLockedUntil: user.accountLockedUntil ?? null,
				lastFailedLoginAt: user.lastFailedLoginAt ?? null,
				isDeleted: user.isDeleted ?? false,
				deletedAt: user.deletedAt ?? null,
				scheduledDeletionAt: user.scheduledDeletionAt ?? null,
				blackListReason: user.blackListReason ?? null,
				blackListedAt: user.blackListedAt ?? null,
			})
			.returning();
		if (!created) throw new Error("PostgreSQL did not return the created user");
		return mapPostgresUser(created);
	}

	async findByEmail(
		clientId: string,
		email: string,
		options?: TenantUserLookupOptions,
	): Promise<TenantUserRecord | null> {
		await this.ensureMigrations();
		const [user] = await this.db
			.select()
			.from(clientUsers)
			.where(
				and(
					eq(clientUsers.clientId, clientId),
					eq(clientUsers.email, email.toLowerCase().trim()),
				),
			)
			.limit(1);
		return user ? mapPostgresUser(user, options) : null;
	}

	async findById(
		clientId: string,
		userId: string,
		options?: TenantUserLookupOptions,
	): Promise<TenantUserRecord | null> {
		await this.ensureMigrations();
		const [user] = await this.db
			.select()
			.from(clientUsers)
			.where(
				and(eq(clientUsers.clientId, clientId), eq(clientUsers.id, userId)),
			)
			.limit(1);
		return user ? mapPostgresUser(user, options) : null;
	}

	async updateUser(
		clientId: string,
		userId: string,
		mutation: TenantUserMutation,
		options?: TenantUserLookupOptions & { match?: TenantUserMatch },
	): Promise<TenantUserRecord | null> {
		await this.ensureMigrations();
		const updates: PgUpdateSetSource<typeof clientUsers> = {
			updatedAt: new Date(),
		};
		for (const [field, value] of Object.entries(mutation.set ?? {})) {
			assignUpdateField(updates, field, value);
		}
		for (const field of mutation.unset ?? []) {
			assignUpdateField(updates, field, null);
		}
		if (mutation.increment?.failedLoginAttempts !== undefined) {
			updates.failedLoginAttempts = sql`
				${clientUsers.failedLoginAttempts}
				+ ${mutation.increment.failedLoginAttempts}
			`;
		}

		const [user] = await this.db
			.update(clientUsers)
			.set(updates)
			.where(and(...matchConditions(clientId, userId, options?.match)))
			.returning();
		return user ? mapPostgresUser(user, options) : null;
	}

	async listUsers(input: {
		clientId: string;
		limit: number;
		cursor?: string;
		status?: ClientUser["status"];
	}): Promise<TenantUserPage> {
		await this.ensureMigrations();
		const conditions: SQL[] = [eq(clientUsers.clientId, input.clientId)];
		if (input.cursor) conditions.push(gt(clientUsers.id, input.cursor));
		if (input.status) conditions.push(eq(clientUsers.status, input.status));
		const rows = await this.db
			.select()
			.from(clientUsers)
			.where(and(...conditions))
			.orderBy(asc(clientUsers.id))
			.limit(input.limit + 1);
		const hasMore = rows.length > input.limit;
		const items = (hasMore ? rows.slice(0, input.limit) : rows).map((row) =>
			mapPostgresUser(row),
		);
		const lastItem = items[items.length - 1];
		return {
			items,
			nextCursor: hasMore && lastItem ? lastItem._id : null,
		};
	}

	async deleteUser(clientId: string, userId: string): Promise<boolean> {
		await this.ensureMigrations();
		const deleted = await this.db
			.delete(clientUsers)
			.where(
				and(eq(clientUsers.clientId, clientId), eq(clientUsers.id, userId)),
			)
			.returning({ id: clientUsers.id });
		return deleted.length > 0;
	}

	async countUsers(clientId: string): Promise<number> {
		await this.ensureMigrations();
		const [result] = await this.db
			.select({ count: count() })
			.from(clientUsers)
			.where(eq(clientUsers.clientId, clientId));
		return result?.count ?? 0;
	}

	async emailExists(clientId: string, email: string): Promise<boolean> {
		await this.ensureMigrations();
		const [user] = await this.db
			.select({ id: clientUsers.id })
			.from(clientUsers)
			.where(
				and(
					eq(clientUsers.clientId, clientId),
					eq(clientUsers.email, email.toLowerCase().trim()),
				),
			)
			.limit(1);
		return Boolean(user);
	}
}

type CachedPool = {
	fingerprint: string;
	pool: Pool;
	store: PostgresTenantStore;
};

export class TenantPostgresPoolCache {
	private readonly entries = new Map<string, CachedPool>();

	async getStore(
		clientId: string,
		connectionString: string,
	): Promise<PostgresTenantStore> {
		const fingerprint = createHash("sha256")
			.update(connectionString)
			.digest("hex");
		const cached = this.entries.get(clientId);
		if (cached?.fingerprint === fingerprint) {
			this.entries.delete(clientId);
			this.entries.set(clientId, cached);
			return cached.store;
		}
		if (cached) {
			this.entries.delete(clientId);
			await this.closePool(cached.pool, clientId);
		}

		const pool = new Pool(
			await getSafePoolConfig(connectionString, TENANT_POOL_MAX_CONNECTIONS),
		);
		const store = new PostgresTenantStore(pool);
		this.entries.set(clientId, { fingerprint, pool, store });
		if (this.entries.size > MAX_CACHED_TENANT_POOLS) {
			const oldestClientId = this.entries.keys().next().value;
			if (oldestClientId) {
				const oldest = this.entries.get(oldestClientId);
				this.entries.delete(oldestClientId);
				if (oldest) void this.closePool(oldest.pool, oldestClientId);
			}
		}
		return store;
	}

	async remove(clientId: string): Promise<void> {
		const cached = this.entries.get(clientId);
		if (!cached) return;
		this.entries.delete(clientId);
		await this.closePool(cached.pool, clientId);
	}

	private async closePool(pool: Pool, clientId: string): Promise<void> {
		try {
			await pool.end();
		} catch (error) {
			logger.error("tenant_postgres_pool_close_failed", {
				clientId,
				error,
			});
		}
	}
}
