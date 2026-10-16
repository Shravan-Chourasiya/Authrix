import * as z from "zod";

// Regex patterns
const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const usernameRegex = /^[A-Za-z][A-Za-z0-9]{4,29}$/;
const passwordRegex =
	/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,64}$/;

// Base schemas
export const emailSchema = z
	.string()
	.email("Invalid email format")
	.min(5, "Email too short")
	.max(100, "Email too long")
	.regex(emailRegex, "Invalid email format");

export const usernameSchema = z
	.string()
	.min(5, "Username must be at least 5 characters")
	.max(30, "Username too long")
	.regex(
		usernameRegex,
		"Username must start with letter and contain only alphanumeric characters",
	);

export const passwordSchema = z
	.string()
	.min(8, "Password must be at least 8 characters")
	.max(128, "Password too long")
	.regex(
		passwordRegex,
		"Password must contain uppercase, lowercase, number, and special character",
	);

export const profileSchema = z.object({
	firstName: z.string().max(50, "First name too long").optional(),
	lastName: z.string().max(50, "Last name too long").optional(),
	bio: z.string().max(160, "Bio too long").optional(),
	country: z.string().max(100, "Country name too long").optional(),
	city: z.string().max(100, "City name too long").optional(),
	avatarUrl: z.string().url("Invalid URL format").optional(),
});

export const phoneNumberRegexSchema = z
	.string()
	.refine((val) => val.startsWith("+"), {
		message:
			"Please add country code along with phone number (e.g. +9198xxxxxx)",
	})
	.e164()
	.regex(/^\+?[1-9]\d{1,14}$/, "Invalid phone number format");

// Register schema
export const registerSchema = z.object({
	username: usernameSchema,
	email: emailSchema,
	password: passwordSchema,
});

// Login/Delete/Recover schema
export const loginDeleteRecoverAccSchema = z.object({
	email: emailSchema,
	password: passwordSchema,
});

// OTP schema
export const otpSchema = z.object({
	otp: z
		.string()
		.length(6, "OTP must be exactly 6 digits")
		.regex(/^\d{6}$/, "OTP must contain only digits"),

	email: emailSchema,
});

// Phone get number schema
export const phoneNumberSchema = z.object({
	phoneNumber: phoneNumberRegexSchema,
});

// Phone verification schema
export const phoneVerificationSchema = z.object({
	phoneNumber: phoneNumberRegexSchema,
	otp: z
		.string()
		.length(6, "OTP must be exactly 6 digits")
		.regex(/^\d{6}$/, "OTP must contain only digits"),
});

// Update details schema
export const updateDetailsSchema = z
	.object({
		fieldToUpdate: z.enum([
			"username",
			"profile",
			"email",
			"password",
			"forgotPassword",
			"profile",
		]),
		newValue: z.string().min(5, "New value required"),
		password: passwordSchema,
		email: emailSchema.optional(),
	})
	.refine(
		(data) => {
			// Validate newValue based on fieldToUpdate
			if (data.fieldToUpdate === "username") {
				return usernameSchema.safeParse(data.newValue).success;
			}
			if (data.fieldToUpdate === "email") {
				return emailSchema.safeParse(data.newValue).success;
			}
			if (data.fieldToUpdate === "password") {
				return passwordSchema.safeParse(data.newValue).success;
			}
			if (data.fieldToUpdate === "forgotPassword") {
				if (!data.email) {
					return false; // Email is required for forgot password flow
				}
				return passwordSchema.safeParse(data.newValue).success;
			}
			if (data.fieldToUpdate === "profile") {
				return profileSchema.safeParse(data.newValue).success;
			}
			return false;
		},
		{
			message: "New value doesn't match the field requirements",
			path: ["newValue"],
		},
	);

// Profile Update schema
export const profileUpdateSchema = z.object({
	newValue: profileSchema,
});

// Forgot password reset schema (Phase 2: uses resetToken, not userId)
export const forgotPasswordResetSchema = z.object({
	resetToken: z.string().min(1, "Reset token is required"),
	newPassword: passwordSchema,
});

// Resend OTP schema
export const otpResendSchema = z.object({
	email: emailSchema,
});

// 2FA verification schema
export const twoFAVerifySchema = z.object({
	email: emailSchema,
	token: z
		.string()
		.length(6, "OTP must be exactly 6 digits")
		.regex(/^\d{6}$/, "OTP must contain only digits"),
});

export const totpSchema = z.object({
	token: z
		.string()
		.length(6, "OTP must be exactly 6 digits")
		.regex(/^\d{6}$/, "OTP must contain only digits"),
});

// AUTH-M2d: 2FA login verification — accepts either a TOTP token or a backup code
export const twoFALoginVerifySchema = z
	.object({
		token: z
			.string()
			.length(6, "OTP must be exactly 6 digits")
			.regex(/^\d{6}$/, "OTP must contain only digits")
			.optional(),
		backupCode: z.string().regex(/^[0-9a-f]{12}$/i).optional(),
	})
	.refine((data) => Boolean(data.token) !== Boolean(data.backupCode), {
		message: "Provide either a TOTP token or a backup code",
	});

// AUTH-M2e: disabling 2FA requires both password and a valid TOTP code
export const disable2FASchema = z.object({
	password: z.string().min(8, "Password must be at least 8 characters"),
	token: z
		.string()
		.length(6, "OTP must be exactly 6 digits")
		.regex(/^\d{6}$/, "OTP must contain only digits"),
});

export const regenerateBackupCodesSchema = disable2FASchema;
