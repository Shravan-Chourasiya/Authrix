import {
	boolean,
	index,
	integer,
	pgEnum,
	pgTable,
	timestamp,
	text,
	uniqueIndex,
	varchar,
} from "drizzle-orm/pg-core";

export const clientUserRoleEnum = pgEnum("client_user_role", [
	"admin",
	"moderator",
	"user",
]);

export const clientUserStatusEnum = pgEnum("client_user_status", [
	"active",
	"inactive",
	"suspended",
	"pending",
	"deleted",
	"blacklisted",
]);

export const clientAuthProviderEnum = pgEnum("client_auth_provider", [
	"email",
	"google",
	"github",
	"facebook",
	"apple",
]);

export const clientUsers = pgTable(
	"client_users",
	{
		id: varchar("id", { length: 24 }).primaryKey(),
		clientId: varchar("client_id", { length: 255 }).notNull(),
		email: varchar("email", { length: 255 }).notNull(),
		username: varchar("username", { length: 50 }),
		passwordHash: varchar("password_hash", { length: 255 }),
		lastPassword: varchar("last_password", { length: 255 }),
		lastPasswordChangedAt: timestamp("last_password_changed_at", {
			withTimezone: true,
		}),
		authProvider: clientAuthProviderEnum("auth_provider")
			.notNull()
			.default("email"),
		authProviderId: varchar("auth_provider_id", { length: 255 }),
		emailVerified: boolean("email_verified").notNull().default(false),
		verifiedAt: timestamp("verified_at", { withTimezone: true }),
		firstName: varchar("first_name", { length: 100 }),
		lastName: varchar("last_name", { length: 100 }),
		avatarUrl: text("avatar_url"),
		bio: varchar("bio", { length: 500 }),
		dateOfBirth: timestamp("date_of_birth", { withTimezone: true }),
		phoneNumber: varchar("phone_number", { length: 20 }),
		role: clientUserRoleEnum("role").notNull().default("user"),
		status: clientUserStatusEnum("status").notNull().default("pending"),
		twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
		twoFactorSecret: varchar("two_factor_secret", { length: 255 }),
		lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
		lastLoginIp: varchar("last_login_ip", { length: 64 }),
		lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
		failedLoginAttempts: integer("failed_login_attempts")
			.notNull()
			.default(0),
		accountLockedUntil: timestamp("account_locked_until", {
			withTimezone: true,
		}),
		lastFailedLoginAt: timestamp("last_failed_login_at", {
			withTimezone: true,
		}),
		isDeleted: boolean("is_deleted").notNull().default(false),
		deletedAt: timestamp("deleted_at", { withTimezone: true }),
		scheduledDeletionAt: timestamp("scheduled_deletion_at", {
			withTimezone: true,
		}),
		blackListReason: varchar("black_list_reason", { length: 500 }),
		blackListedAt: timestamp("black_listed_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(table) => [
		uniqueIndex("client_users_client_email_idx").on(
			table.clientId,
			table.email,
		),
		index("client_users_client_status_id_idx").on(
			table.clientId,
			table.status,
			table.id,
		),
	],
);
