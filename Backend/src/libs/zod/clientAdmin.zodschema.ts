import z from "zod";
import { emailSchema, passwordSchema } from "./auth.zodschema.js";

const clientRoleSchema = z.enum(["admin", "moderator", "user"]);
const clientStatusSchema = z.enum(["active", "suspended"]);
const clientUserStatusFilterSchema = z.enum([
	"active",
	"inactive",
	"suspended",
	"pending",
	"deleted",
	"blacklisted",
]);

const adminProfileSchema = z
	.object({
		firstName: z.string().max(50).optional(),
		lastName: z.string().max(50).optional(),
		avatarUrl: z.string().url().optional(),
		bio: z.string().max(500).optional(),
		dateOfBirth: z
			.string()
			.refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date")
			.optional(),
		phoneNumber: z
			.string()
			.regex(/^\+?[1-9]\d{1,14}$/)
			.optional(),
	})
	.strict()
	.refine((profile) => Object.keys(profile).length > 0, {
		message: "At least one profile field is required",
	});

const adminEditableUserFields = z
	.object({
		email: emailSchema.optional(),
		username: z
			.string()
			.min(3)
			.max(40)
			.regex(/^[a-zA-Z0-9_]+$/)
			.optional(),
		role: clientRoleSchema.optional(),
		profile: adminProfileSchema.optional(),
		status: clientStatusSchema.optional(),
	})
	.strict()
	.refine(
		(fields) => Object.values(fields).some((value) => value !== undefined),
		{
			message: "At least one editable field is required",
		},
	);

export const adminModifyUserSchema = z
	.object({
		userNewData: adminEditableUserFields,
	})
	.strict();

export type AdminEditableClientUserDataType = z.infer<
	typeof adminEditableUserFields
>;

export const adminAddNewUserSchema = z
	.object({
		newUserData: z
			.object({
				email: emailSchema,
				username: z
					.string()
					.min(3)
					.max(40)
					.regex(/^[a-zA-Z0-9_]+$/),
				password: passwordSchema,
				role: clientRoleSchema.optional(),
				status: clientStatusSchema.optional(),
				profile: adminProfileSchema.optional(),
			})
			.strict(),
	})
	.strict();

export const adminSetUserPasswordSchema = z
	.object({
		newPassword: passwordSchema,
	})
	.strict();

export const adminUserListQuerySchema = z
	.object({
		limit: z.coerce.number().int().min(1).max(100).default(50),
		cursor: z
			.string()
			.regex(/^[0-9a-f]{24}$/i)
			.optional(),
	})
	.strict();

export const adminFilteredUserListQuerySchema = z
	.object({
		status: clientUserStatusFilterSchema,
		limit: z.coerce.number().int().min(1).max(100).default(50),
		cursor: z
			.string()
			.regex(/^[0-9a-f]{24}$/i)
			.optional(),
	})
	.strict();

export const adminUserStatusSchema = z.discriminatedUnion("action", [
	z
		.object({
			action: z.literal("blacklist"),
			blackListReason: z.string().max(500).optional(),
		})
		.strict(),
	z
		.object({
			action: z.literal("unblacklist"),
		})
		.strict(),
]);

export const tenantPostgresConnectionSchema = z
	.object({
		connectionString: z
			.string()
			.min(1)
			.max(2048)
			.url()
			.refine((value) => {
				try {
					const protocol = new URL(value).protocol;
					return protocol === "postgres:" || protocol === "postgresql:";
				} catch {
					return false;
				}
			}, "A PostgreSQL connection URL is required")
			.refine((value) => {
				try {
					const parsed = new URL(value);
					return !parsed.search && !parsed.hash;
				} catch {
					return false;
				}
			}, "Connection URL must not contain query parameters"),
	})
	.strict();
