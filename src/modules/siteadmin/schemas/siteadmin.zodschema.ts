import z from "zod";
import {
	emailSchema,
	passwordSchema,
	usernameSchema,
} from "../../../libs/zod/auth.zodschema.js";

// ── API Key schemas ────────────────────────────────────────────────────────────

export const adminCreateApiKeySchema = z.object({
	name: z.string().min(5).max(50),
	description: z.string().min(10).max(300).optional(),
	env: z.enum(["production", "development", "test"]),
	scopes: z.array(z.string().min(1)).min(1),
	allowedIPs: z.array(z.string()).default(["0.0.0.0"]).optional(),
});

export const adminModifyApiKeySchema = z.object({
	name: z.string().min(5).max(50).optional(),
	description: z.string().min(10).max(300).optional(),
	scopes: z.array(z.string().min(1)).min(1).optional(),
	allowedIPs: z.array(z.string()).optional(),
	keyStatus: z.enum(["active", "revoked", "expired", "blacklisted"]).optional(),
}).refine((d) => Object.keys(d).length > 0, { message: "At least one field must be provided" });

export const apiKeyReasonSchema = z.object({
	reason: z.string().max(300).optional(),
});

// ── Subscription schemas ───────────────────────────────────────────────────────

export const adminCreateSubscriptionSchema = z.object({
	subscriptionType: z.enum(["Free", "Basic", "Pro"]),
	subscriptionStatus: z.enum(["Active", "Expired", "Cancelled", "Suspended", "Pending"]),
	subscriptionEndDate: z.coerce.date(),
});

export const extendTrialSchema = z.object({
	days: z.number().int().positive(),
});

export const changeSubscriptionTierSchema = z.object({
	subscriptionType: z.enum(["Free", "Basic", "Pro"]),
});

// ── User schemas ───────────────────────────────────────────────────────────────

export const adminCreateUserSchema = z.object({
	username: usernameSchema,
	email: emailSchema,
	password: passwordSchema,
	role: z.enum(["user", "developer", "moderator", "admin"]).optional(),
}).strict();

export const adminModifyUserSchema = z.object({
	username: usernameSchema.optional(),
	email: emailSchema.optional(),
	phone: z.string().min(1).max(20).optional(),
	profile: z.object({
		firstName: z.string().max(50).optional(),
		lastName: z.string().max(50).optional(),
		bio: z.string().max(500).optional(),
		country: z.string().optional(),
	}).strict().optional(),
}).strict().refine((d) => Object.keys(d).length > 0, { message: "At least one field must be provided" });

export const assignRoleSchema = z.object({
	role: z.enum(["user", "developer", "moderator", "admin"]),
}).strict();

export const adminUsersQuerySchema = z.object({
	limit: z.coerce.number().int().min(1).max(100).default(50),
	cursor: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
}).strict();

export const adminFilteredUsersQuerySchema = adminUsersQuerySchema.extend({
	status: z.enum(["active", "unverified", "suspended", "deleted"]),
}).strict();

export const forcePasswordResetSchema = z.object({}).strict().optional();

// ── Metrics / report schemas ───────────────────────────────────────────────────

export const metricsQuerySchema = z.object({
	from: z.coerce.date().optional(),
	to: z.coerce.date().optional(),
	limit: z.coerce.number().int().positive().max(1000).default(100).optional(),
});

export const exportMetricsSchema = z.object({
	format: z.enum(["json", "csv"]).default("json"),
	from: z.coerce.date().optional(),
	to: z.coerce.date().optional(),
});

export const generateReportSchema = z.object({
	type: z.enum(["usage", "errors", "latency", "growth"]),
	from: z.coerce.date().optional(),
	to: z.coerce.date().optional(),
});
