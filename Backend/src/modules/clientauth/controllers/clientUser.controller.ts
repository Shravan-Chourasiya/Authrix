import type { NextFunction, Request, Response } from "express";
import crypto from "node:crypto";
import type * as z from "zod";
import { standardResponse } from "../../../utils/apiResponse.utils.js";
import { otpService } from "../../../services/redisotp.service.js";
import { clientUserUtils } from "../utils/clientUserUtils.js";
import type { UpdatePatch } from "../utils/clientUserUtils.js";
import {
	AUTH_CONSTANTS,
	CLIENT_OTP_PURPOSES,
	CLIENT_REDIS_PREFIXES as _CLIENT_REDIS_PREFIXES,
} from "../../../constants.js";
import { DUMMY_PASSWORD_HASH } from "../../../utils/dummyHash.utils.js";
import type {
	TenantStore,
	TenantUserMutation,
} from "../types/tenantStore.type.js";
import type { ClientSessionStaticMethods } from "../types/clientSession.type.js";
import type { ClientAuthenticatedRequest } from "../middlewares/clientAccessToken.middleware.js";
import type {
	RegisterSchema,
	LoginSchema,
	UpdateUsernameSchema,
	ResendOTPSchema,
	DeleteAccountSchema,
	RecoverAccountSchema,
	UpdateEmailSchema,
	ForgotPasswordSchema,
	UpdatePasswordSchema,
	VerifyEmailOnRegisterSchema,
	VerifyCurrentEmailSchema,
	VerifyNewEmailSchema,
	VerifyForgotPasswordSchema,
	VerifyUpdatePasswordSchema,
	VerifyAccountRecoverySchema,
} from "../utils/zodSchemas.js";
import {
	getClientOtpKeyPrefix,
	sendAndStoreOTP,
} from "../utils/clientUserController.utils.js";
import {
	CLIENT_ACCESS_TOKEN_TTL_SECONDS,
	CLIENT_SESSION_TTL_MS,
	createRefreshToken,
	hashRefreshToken,
	signClientAccessToken,
} from "../utils/clientSessionTokens.utils.js";

type RequestWithApiOwner = Request & { apiOwnerId?: string };
type UserModel = TenantStore;

function toTenantMutation(patch: UpdatePatch): TenantUserMutation {
	return {
		...(patch.$set ? { set: patch.$set } : {}),
		...(patch.$unset ? { unset: Object.keys(patch.$unset) } : {}),
	};
}

// ─── Register ─────────────────────────────────────────────────────────────────

export async function registerController(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	userModel: UserModel,
) {
	try {
		const { username, email, password }: z.infer<typeof RegisterSchema> =
			req.body;
		const clientId = req.apiOwnerId!;

		// CUSR-H2: check for verified account first, then unverified.
		const existingVerified = await userModel.findByEmail(clientId, email);
		if (existingVerified?.emailVerified) {
			// Generic response — don't reveal whether the email is registered.
			return res
				.status(200)
				.json(
					standardResponse(
						true,
						"If this email can be used, a verification code will be sent.",
					),
				);
		}

		if (existingVerified && !existingVerified.emailVerified) {
			// Overwrite the stored password hash so a pre-hijack attacker's
			// password can't be used after the real owner verifies the email.
			const newHash = await clientUserUtils.hashPassword(password);
			await userModel.updateUser(clientId, existingVerified._id, {
				set: { passwordHash: newHash },
			});
			const result = await sendAndStoreOTP(
				clientId,
				email,
				CLIENT_OTP_PURPOSES.VERIFY_EMAIL_REGISTER,
				existingVerified._id.toString(),
				"resendOtp",
			);
			if (!result.success) {
				return res
					.status(200)
					.json(
						standardResponse(
							true,
							"If this email can be used, a verification code will be sent.",
						),
					);
			}
			return res
				.status(200)
				.json(
					standardResponse(
						true,
						"If this email can be used, a verification code will be sent.",
					),
				);
		}

		const passwordHash = await clientUserUtils.hashPassword(password);

		const doc = await userModel.createUser(clientId, {
			email: email.toLowerCase().trim(),
			passwordHash,
			username: username?.toLowerCase(),
			authProvider: "email",
			emailVerified: false,
			profile: {},
			role: "user",
			status: "pending",
			twoFactorEnabled: false,
			failedLoginAttempts: 0,
			isDeleted: false,
		});

		const result = await sendAndStoreOTP(
			clientId,
			email,
			CLIENT_OTP_PURPOSES.VERIFY_EMAIL_REGISTER,
			doc._id.toString(),
			"verifyEmailOR",
		);

		if (!result.success) {
			await userModel.deleteUser(clientId, doc._id);
			return res
				.status(200)
				.json(
					standardResponse(
						true,
						"If this email can be used, a verification code will be sent.",
					),
				);
		}

		return res
			.status(200)
			.json(
				standardResponse(
					true,
					"If this email can be used, we sent a verification code.",
				),
			);
	} catch (error) {
		if (
			typeof error === "object" &&
			error !== null &&
			"code" in error &&
			error.code === 11000
		) {
			return res
				.status(200)
				.json(
					standardResponse(
						true,
						"If this email can be used, a verification code will be sent.",
					),
				);
		}
		next(error);
	}
}

// ─── Login ────────────────────────────────────────────────────────────────────

export async function loginController(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	userModel: UserModel,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { email, password }: z.infer<typeof LoginSchema> = req.body;
		const clientId = req.apiOwnerId!;

		// CUSR-M1: fetch user; run a dummy bcrypt compare when the user is not
		// found so the response timing is identical (prevents enumeration).
		const user = await userModel.findByEmail(clientId, email, {
			includeSecrets: true,
		});
		const hashToCompare = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
		const isPasswordValid = await clientUserUtils.comparePassword(
			password,
			hashToCompare,
		);

		// AUTH-H3: enforce lock / status BEFORE the password check — these are
		// security states that must block login regardless of credentials.
		if (user?.accountLockedUntil && user.accountLockedUntil > new Date()) {
			return res
				.status(401)
				.json(standardResponse(false, "Invalid email or password."));
		}
		if (user && user.status !== "active" && user.status !== "pending") {
			return res
				.status(401)
				.json(standardResponse(false, "Invalid email or password."));
		}

		if (!user || !isPasswordValid) {
			// AUTH-H3: atomic $inc so parallel guesses don't under-count.
			if (user) {
				const updated = await userModel.updateUser(clientId, user._id, {
					increment: { failedLoginAttempts: 1 },
					set: { lastFailedLoginAt: new Date() },
				});
				if (updated) {
					const lockPatch = clientUserUtils.buildLockEscalationPatch(
						updated.failedLoginAttempts,
					);
					if (lockPatch) {
						await userModel.updateUser(
							clientId,
							user._id,
							toTenantMutation(lockPatch),
						);
					}
				}
			}
			// CUSR-M1: generic error — same status + message for unknown email
			// and wrong password.
			return res
				.status(401)
				.json(standardResponse(false, "Invalid email or password."));
		}

		// Password correct — check remaining account states.
		if (!user.emailVerified) {
			// AUTH-M7: correct password on unverified account — don't count as
			// failure, resend OTP.
			const result = await sendAndStoreOTP(
				clientId,
				email,
				CLIENT_OTP_PURPOSES.VERIFY_EMAIL_REGISTER,
				user._id.toString(),
				"resendOtp",
			);
			if (!result.success) {
				return res.status(503).json(standardResponse(false, result.message!));
			}
			return res
				.status(403)
				.json(
					standardResponse(
						false,
						"Email not verified. A new verification code has been sent to your email.",
					),
				);
		}
		if (!user.passwordHash) {
			return res
				.status(403)
				.json(
					standardResponse(
						false,
						"Password login not available for this account.",
					),
				);
		}

		if (user.status !== "active") {
			return res
				.status(401)
				.json(standardResponse(false, "Invalid email or password."));
		}

		// Successful login — reset failed-login counter atomically.
		await userModel.updateUser(
			clientId,
			user._id,
			toTenantMutation(
				clientUserUtils.buildLoginSuccessPatch(req.ip ?? "unknown"),
			),
		);

		const familyId = crypto.randomBytes(16).toString("hex");
		const refreshToken = createRefreshToken(familyId);
		const expiresAt = new Date(Date.now() + CLIENT_SESSION_TTL_MS);
		const session = await clientSessionModel.create({
			clientId,
			userId: user._id,
			familyId,
			refreshHash: hashRefreshToken(refreshToken),
			usedRefreshHashes: [],
			userAgent: (req.get("user-agent") ?? "unknown").slice(0, 512),
			ip: (req.ip ?? "unknown").slice(0, 64),
			expiresAt,
		});
		const accessToken = signClientAccessToken({
			userId: user._id.toString(),
			clientId,
			role: user.role,
			sessionId: session._id.toString(),
		});

		return res.status(200).json(
			standardResponse(true, "Login successful", {
				user: {
					id: user._id.toString(),
					email: user.email,
					...(user.username ? { username: user.username } : {}),
					role: user.role,
					profile: user.profile,
				},
				accessToken,
				refreshToken,
				expiresIn: CLIENT_ACCESS_TOKEN_TTL_SECONDS,
			}),
		);
	} catch (error) {
		next(error);
	}
}

// ─── Unified OTP Verification ─────────────────────────────────────────────────
// Purpose values (from CLIENT_OTP_PURPOSES in constants.ts):
//   ve-em-or  → verify email on registration      body: { email, otp }
//   ve-em-cu  → verify current email before change body: { otp }
//   ve-em-up  → verify new email after update      body: { newEmail, otp }
//   fr-pa     → forgot-password OTP + reset       body: { email, otp, newPassword }
//   up-pa     → authenticated password update     body: { otp, newPassword }
//   ac-re     → account recovery OTP              body: { email, otp }
// Authenticated-purpose user identity comes from the access token.

export async function verifyOTPController(
	req: ClientAuthenticatedRequest,
	res: Response,
	next: NextFunction,
	userModel: UserModel,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const clientId = req.apiOwnerId!;
		const purpose = req.query.purpose;

		if (!purpose || typeof purpose !== "string") {
			return res
				.status(400)
				.json(standardResponse(false, "?purpose query param is required"));
		}

		switch (purpose) {
			// ── Verify email on registration ─────────────────────────────────────
			case CLIENT_OTP_PURPOSES.VERIFY_EMAIL_REGISTER: {
				const {
					email,
					otp,
					password,
				}: z.infer<typeof VerifyEmailOnRegisterSchema> = req.body;

				const user = await userModel.findByEmail(clientId, email);
				if (!user) {
					return res
						.status(400)
						.json(
							standardResponse(false, "Invalid or expired verification code"),
						);
				}
				if (user.emailVerified) {
					return res
						.status(400)
						.json(
							standardResponse(false, "Invalid or expired verification code"),
						);
				}

				const otpResult = await otpService.verifyOTP(
					email,
					otp,
					CLIENT_OTP_PURPOSES.VERIFY_EMAIL_REGISTER,
					getClientOtpKeyPrefix(clientId),
				);
				if (!otpResult.success || otpResult.userId !== user._id.toString()) {
					return res
						.status(400)
						.json(
							standardResponse(false, "Invalid or expired verification code"),
						);
				}

				// AUTH-M8: bind the password at verify time, not at register time.
				// The person who proves inbox control sets the password.
				const newPasswordHash = await clientUserUtils.hashPassword(password);
				const baseVerifyPatch = clientUserUtils.buildVerifyEmailPatch();
				await userModel.updateUser(
					clientId,
					user._id,
					toTenantMutation({
						...baseVerifyPatch,
						$set: {
							...baseVerifyPatch.$set,
							passwordHash: newPasswordHash,
						},
					}),
				);

				return res
					.status(200)
					.json(
						standardResponse(
							true,
							"Email verified successfully. You can now login.",
						),
					);
			}

			// ── Verify current email before starting an email change ─────────────
			case CLIENT_OTP_PURPOSES.VERIFY_CURRENT_EMAIL: {
				const authenticatedUserId = req.clientUserId;
				if (!authenticatedUserId) {
					return res.status(401).json(standardResponse(false, "Unauthorized"));
				}
				const { otp }: z.infer<typeof VerifyCurrentEmailSchema> = req.body;
				const user = await userModel.findById(clientId, authenticatedUserId, {
					includeSecrets: true,
				});
				if (!user) {
					return res.status(401).json(standardResponse(false, "Unauthorized"));
				}

				const otpResult = await otpService.verifyOTP(
					user.email,
					otp,
					CLIENT_OTP_PURPOSES.VERIFY_CURRENT_EMAIL,
					getClientOtpKeyPrefix(clientId),
				);
				if (
					!otpResult.success ||
					otpResult.userId !== user._id.toString() ||
					!otpResult.newValue
				) {
					return res
						.status(400)
						.json(
							standardResponse(false, "Invalid or expired verification code"),
						);
				}

				const taken = await userModel.emailExists(clientId, otpResult.newValue);
				if (taken) {
					return res
						.status(409)
						.json(standardResponse(false, "Email already in use"));
				}

				const sendResult = await sendAndStoreOTP(
					clientId,
					otpResult.newValue,
					CLIENT_OTP_PURPOSES.VERIFY_NEW_EMAIL,
					user._id.toString(),
					"verifyEmailUP",
				);
				if (!sendResult.success) {
					return res
						.status(503)
						.json(standardResponse(false, sendResult.message!));
				}

				return res
					.status(200)
					.json(
						standardResponse(
							true,
							"Verification code sent to the new email address.",
						),
					);
			}

			// ── Verify new email (step 2 of email update) ────────────────────────
			case CLIENT_OTP_PURPOSES.VERIFY_NEW_EMAIL: {
				const { newEmail, otp }: z.infer<typeof VerifyNewEmailSchema> =
					req.body;
				const authenticatedUserId = req.clientUserId;
				if (!authenticatedUserId) {
					return res.status(401).json(standardResponse(false, "Unauthorized"));
				}
				const otpResult = await otpService.verifyOTP(
					newEmail,
					otp,
					CLIENT_OTP_PURPOSES.VERIFY_NEW_EMAIL,
					getClientOtpKeyPrefix(clientId),
				);
				if (!otpResult.success || otpResult.userId !== authenticatedUserId) {
					return res
						.status(400)
						.json(
							standardResponse(false, "Invalid or expired verification code"),
						);
				}

				const user = await userModel.findById(clientId, authenticatedUserId);
				if (!user) {
					return res
						.status(400)
						.json(standardResponse(false, "Invalid or expired reset request"));
				}

				const taken = await userModel.emailExists(clientId, newEmail);
				if (taken) {
					return res
						.status(409)
						.json(standardResponse(false, "Email already in use"));
				}

				await userModel.updateUser(clientId, user._id, {
					set: { email: newEmail.toLowerCase().trim() },
				});

				return res
					.status(200)
					.json(standardResponse(true, "Email updated successfully."));
			}

			// ── Forgot password: verify OTP + reset password ─────────────────────
			case CLIENT_OTP_PURPOSES.FORGOT_PASSWORD: {
				const {
					email,
					otp,
					newPassword,
				}: z.infer<typeof VerifyForgotPasswordSchema> = req.body;

				const user = await userModel.findByEmail(clientId, email, {
					includeSecrets: true,
				});
				if (!user) {
					return res
						.status(400)
						.json(standardResponse(false, "Invalid or expired reset request"));
				}

				const otpResult = await otpService.verifyOTP(
					email,
					otp,
					CLIENT_OTP_PURPOSES.FORGOT_PASSWORD,
					getClientOtpKeyPrefix(clientId),
				);
				if (!otpResult.success || otpResult.userId !== user._id.toString()) {
					return res
						.status(400)
						.json(standardResponse(false, "Invalid or expired reset request"));
				}

				const matchesCurrentPassword =
					user.passwordHash !== undefined &&
					(await clientUserUtils.comparePassword(
						newPassword,
						user.passwordHash,
					));
				const matchesPreviousPassword = await clientUserUtils.isPasswordReused(
					newPassword,
					user.lastPassword,
				);
				if (matchesCurrentPassword || matchesPreviousPassword) {
					return res
						.status(400)
						.json(
							standardResponse(
								false,
								"New password must differ from the current and previous password",
							),
						);
				}

				const newHash = await clientUserUtils.hashPassword(newPassword);
				await userModel.updateUser(
					clientId,
					user._id,
					toTenantMutation(
						clientUserUtils.buildPasswordChangePatch(
							newHash,
							user.passwordHash,
						),
					),
				);
				await clientSessionModel.deleteMany({
					clientId,
					userId: user._id,
				});

				return res
					.status(200)
					.json(
						standardResponse(
							true,
							"Password reset successfully. You can now login.",
						),
					);
			}

			// ── Authenticated password update: verify OTP + set new password ─────
			case CLIENT_OTP_PURPOSES.UPDATE_PASSWORD: {
				const { otp, newPassword }: z.infer<typeof VerifyUpdatePasswordSchema> =
					req.body;
				const authenticatedUserId = req.clientUserId;
				if (!authenticatedUserId) {
					return res.status(401).json(standardResponse(false, "Unauthorized"));
				}

				const user = await userModel.findById(clientId, authenticatedUserId, {
					includeSecrets: true,
				});
				if (!user) {
					return res.status(401).json(standardResponse(false, "Unauthorized"));
				}

				// OTP stored against user's registered email + up-pa purpose
				const otpResult = await otpService.verifyOTP(
					user.email,
					otp,
					CLIENT_OTP_PURPOSES.UPDATE_PASSWORD,
					getClientOtpKeyPrefix(clientId),
				);
				if (!otpResult.success || otpResult.userId !== user._id.toString()) {
					return res
						.status(400)
						.json(
							standardResponse(false, "Invalid or expired verification code"),
						);
				}

				const matchesCurrentPassword =
					user.passwordHash !== undefined &&
					(await clientUserUtils.comparePassword(
						newPassword,
						user.passwordHash,
					));
				const matchesPreviousPassword = await clientUserUtils.isPasswordReused(
					newPassword,
					user.lastPassword,
				);
				if (matchesCurrentPassword || matchesPreviousPassword) {
					return res
						.status(400)
						.json(
							standardResponse(
								false,
								"New password must differ from the current and previous password",
							),
						);
				}

				const newHash = await clientUserUtils.hashPassword(newPassword);
				await userModel.updateUser(
					clientId,
					user._id,
					toTenantMutation(
						clientUserUtils.buildPasswordChangePatch(
							newHash,
							user.passwordHash,
						),
					),
				);
				await clientSessionModel.deleteMany({
					clientId,
					userId: user._id,
				});

				return res
					.status(200)
					.json(standardResponse(true, "Password updated successfully."));
			}

			// ── Account recovery: verify OTP + restore account ───────────────────
			case CLIENT_OTP_PURPOSES.ACCOUNT_RECOVERY: {
				const { email, otp }: z.infer<typeof VerifyAccountRecoverySchema> =
					req.body;

				const user = await userModel.findByEmail(clientId, email);
				if (!user) {
					return res
						.status(400)
						.json(standardResponse(false, "Invalid or expired recovery code"));
				}
				if (!user.isDeleted) {
					return res
						.status(400)
						.json(
							standardResponse(false, "Account is not scheduled for deletion"),
						);
				}

				const otpResult = await otpService.verifyOTP(
					email,
					otp,
					CLIENT_OTP_PURPOSES.ACCOUNT_RECOVERY,
					getClientOtpKeyPrefix(clientId),
				);
				if (!otpResult.success || otpResult.userId !== user._id.toString()) {
					return res
						.status(400)
						.json(standardResponse(false, "Invalid or expired recovery code"));
				}

				await userModel.updateUser(
					clientId,
					user._id,
					toTenantMutation(
						clientUserUtils.buildRestorePatch(user.emailVerified),
					),
				);

				return res
					.status(200)
					.json(
						standardResponse(
							true,
							"Account recovered successfully. You can now login.",
						),
					);
			}
		}
	} catch (error) {
		next(error);
	}
}

// ─── Initiate Email Update ────────────────────────────────────────────────────
// Step 1: authenticated, confirms password, checks new email not taken,
//         sends OTP to the CURRENT email to confirm real user intent.
// Step 2: /verify?purpose=ve-em-up — sends OTP to new email after step 1 passes.
// Step 3: /verify?purpose=ve-em-up with newEmail+otp commits the change.

export async function initiateEmailUpdateController(
	req: ClientAuthenticatedRequest,
	res: Response,
	next: NextFunction,
	userModel: UserModel,
) {
	try {
		const { password, newEmail }: z.infer<typeof UpdateEmailSchema> = req.body;
		const clientId = req.apiOwnerId!;
		const userId = req.clientUserId;
		if (!userId) {
			return res.status(401).json(standardResponse(false, "Unauthorized"));
		}

		const user = await userModel.findById(clientId, userId, {
			includeSecrets: true,
		});
		if (!user) {
			return res.status(404).json(standardResponse(false, "User not found"));
		}
		if (!user.passwordHash) {
			return res
				.status(403)
				.json(
					standardResponse(
						false,
						"Password login not available for this account",
					),
				);
		}

		const isPasswordValid = await clientUserUtils.comparePassword(
			password,
			user.passwordHash,
		);
		if (!isPasswordValid) {
			return res.status(401).json(standardResponse(false, "Invalid password"));
		}

		const taken = await userModel.emailExists(clientId, newEmail);
		if (taken) {
			return res
				.status(409)
				.json(standardResponse(false, "Email already in use"));
		}

		// OTP sent to CURRENT email; newEmail stored as newValue in Redis
		// so that the ve-em-up verify case knows where to send the next OTP
		const result = await sendAndStoreOTP(
			clientId,
			user.email,
			CLIENT_OTP_PURPOSES.VERIFY_CURRENT_EMAIL,
			user._id.toString(),
			"verifyCurrentEmail",
			newEmail,
		);
		if (!result.success) {
			return res.status(503).json(standardResponse(false, result.message!));
		}

		return res
			.status(200)
			.json(
				standardResponse(
					true,
					"OTP sent to your current email. Verify via /verify?purpose=ve-em-cu",
				),
			);
	} catch (error) {
		next(error);
	}
}

// ─── Initiate Forgot Password ─────────────────────────────────────────────────
// Unauthenticated. Sends OTP to registered email.
// Completed via /verify?purpose=fr-pa (OTP + newPassword in one call).

export async function initiateForgotPasswordController(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	userModel: UserModel,
) {
	try {
		const { email }: z.infer<typeof ForgotPasswordSchema> = req.body;
		const clientId = req.apiOwnerId!;

		const user = await userModel.findByEmail(clientId, email);
		if (!user) {
			// Intentionally vague — prevents email enumeration
			return res
				.status(200)
				.json(
					standardResponse(
						true,
						"If this email is registered, an OTP has been sent.",
					),
				);
		}

		const result = await sendAndStoreOTP(
			clientId,
			email,
			CLIENT_OTP_PURPOSES.FORGOT_PASSWORD,
			user._id.toString(),
			"resetPassword",
		);
		if (!result.success) {
			return res
				.status(200)
				.json(
					standardResponse(
						true,
						"If this email is registered, an OTP has been sent.",
					),
				);
		}

		return res
			.status(200)
			.json(
				standardResponse(
					true,
					"If this email is registered, an OTP has been sent.",
				),
			);
	} catch (error) {
		next(error);
	}
}

// ─── Initiate Update Password ─────────────────────────────────────────────────
// Authenticated. Verifies current password, then sends OTP to registered email.
// Completed via /verify?purpose=up-pa (OTP + newPassword).

export async function initiateUpdatePasswordController(
	req: ClientAuthenticatedRequest,
	res: Response,
	next: NextFunction,
	userModel: UserModel,
) {
	try {
		const { oldPassword }: z.infer<typeof UpdatePasswordSchema> = req.body;
		const clientId = req.apiOwnerId!;
		const userId = req.clientUserId;
		if (!userId) {
			return res.status(401).json(standardResponse(false, "Unauthorized"));
		}

		const user = await userModel.findById(clientId, userId, {
			includeSecrets: true,
		});
		if (!user) {
			return res.status(404).json(standardResponse(false, "User not found"));
		}
		if (!user.passwordHash) {
			return res
				.status(403)
				.json(
					standardResponse(
						false,
						"Password login not available for this account",
					),
				);
		}

		const isOldValid = await clientUserUtils.comparePassword(
			oldPassword,
			user.passwordHash,
		);
		if (!isOldValid) {
			return res
				.status(401)
				.json(standardResponse(false, "Current password is incorrect"));
		}

		const result = await sendAndStoreOTP(
			clientId,
			user.email,
			CLIENT_OTP_PURPOSES.UPDATE_PASSWORD,
			user._id.toString(),
			"updatePassword",
		);
		if (!result.success) {
			return res.status(503).json(standardResponse(false, result.message!));
		}

		return res
			.status(200)
			.json(
				standardResponse(
					true,
					"OTP sent to your registered email. Verify via /verify?purpose=up-pa",
				),
			);
	} catch (error) {
		next(error);
	}
}

// ─── Update Username ──────────────────────────────────────────────────────────
// Authenticated. Confirms user belongs to this client, no password needed.

export async function updateUsernameController(
	req: ClientAuthenticatedRequest,
	res: Response,
	next: NextFunction,
	userModel: UserModel,
) {
	try {
		const { newUsername }: z.infer<typeof UpdateUsernameSchema> = req.body;
		const clientId = req.apiOwnerId!;
		const userId = req.clientUserId;
		if (!userId) {
			return res.status(401).json(standardResponse(false, "Unauthorized"));
		}

		const user = await userModel.findById(clientId, userId);
		if (!user) {
			return res.status(404).json(standardResponse(false, "User not found"));
		}

		await userModel.updateUser(clientId, userId, {
			set: { username: newUsername.toLowerCase() },
		});

		return res
			.status(200)
			.json(standardResponse(true, "Username updated successfully"));
	} catch (error) {
		next(error);
	}
}

// ─── Resend OTP ───────────────────────────────────────────────────────────────

export async function resendOTPController(
	req: ClientAuthenticatedRequest,
	res: Response,
	next: NextFunction,
	userModel: UserModel,
) {
	try {
		const { email }: z.infer<typeof ResendOTPSchema> = req.body;
		const purpose = req.query.purpose;
		if (!purpose || typeof purpose !== "string") {
			return res
				.status(400)
				.json(standardResponse(false, "?purpose query param is required"));
		}

		const clientId = req.apiOwnerId!;
		const validPurposes = new Set<string>(Object.values(CLIENT_OTP_PURPOSES));
		if (!validPurposes.has(purpose)) {
			return res
				.status(400)
				.json(standardResponse(false, "Invalid OTP purpose"));
		}

		const keyPrefix = getClientOtpKeyPrefix(clientId);
		const genericPublicPurposes = new Set<string>([
			CLIENT_OTP_PURPOSES.VERIFY_EMAIL_REGISTER,
			CLIENT_OTP_PURPOSES.FORGOT_PASSWORD,
			CLIENT_OTP_PURPOSES.ACCOUNT_RECOVERY,
		]);
		const isGenericPublicPurpose = genericPublicPurposes.has(purpose);
		const genericResponse = () =>
			res
				.status(200)
				.json(
					standardResponse(
						true,
						"If this email can receive a code, one will be sent.",
					),
				);
		const user = req.clientUserId
			? await userModel.findById(clientId, req.clientUserId)
			: await userModel.findByEmail(clientId, email);
		if (!user) {
			if (isGenericPublicPurpose) return genericResponse();
			return res.status(404).json(standardResponse(false, "User not found"));
		}
		if (
			!req.clientUserId &&
			((purpose === CLIENT_OTP_PURPOSES.VERIFY_EMAIL_REGISTER &&
				user.emailVerified) ||
				(purpose === CLIENT_OTP_PURPOSES.ACCOUNT_RECOVERY && !user.isDeleted))
		) {
			return genericResponse();
		}
		let otpEmail = email;
		let newValue: string | undefined;
		if (req.clientUserId) {
			if (purpose === CLIENT_OTP_PURPOSES.VERIFY_NEW_EMAIL) {
				const pendingOtp = await otpService.getOTPData(
					email,
					purpose,
					keyPrefix,
				);
				if (pendingOtp?.userId !== user._id.toString()) {
					return res
						.status(400)
						.json(standardResponse(false, "No pending email update"));
				}
			} else {
				if (user.email.toLowerCase() !== email.toLowerCase()) {
					return res
						.status(403)
						.json(
							standardResponse(
								false,
								"Email does not match the authenticated user",
							),
						);
				}
				otpEmail = user.email;
				if (purpose === CLIENT_OTP_PURPOSES.VERIFY_CURRENT_EMAIL) {
					const pendingOtp = await otpService.getOTPData(
						user.email,
						purpose,
						keyPrefix,
					);
					if (
						pendingOtp?.userId !== user._id.toString() ||
						!pendingOtp.newValue
					) {
						return res
							.status(400)
							.json(standardResponse(false, "No pending email update"));
					}
					newValue = pendingOtp.newValue;
				}
			}
		}

		const result = await sendAndStoreOTP(
			clientId,
			otpEmail,
			purpose,
			user._id.toString(),
			"resendOtp",
			newValue,
		);
		if (!result.success) {
			if (isGenericPublicPurpose) return genericResponse();
			return res.status(503).json(standardResponse(false, result.message!));
		}

		if (isGenericPublicPurpose) return genericResponse();
		return res
			.status(200)
			.json(
				standardResponse(
					true,
					"OTP resent successfully. Please check your email.",
				),
			);
	} catch (error) {
		next(error);
	}
}

// ─── Delete Account ───────────────────────────────────────────────────────────

export async function deleteAccountController(
	req: ClientAuthenticatedRequest,
	res: Response,
	next: NextFunction,
	userModel: UserModel,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { password }: z.infer<typeof DeleteAccountSchema> = req.body;
		const clientId = req.apiOwnerId!;
		const userId = req.clientUserId;
		if (!userId) {
			return res.status(401).json(standardResponse(false, "Unauthorized"));
		}

		const user = await userModel.findById(clientId, userId, {
			includeSecrets: true,
		});
		if (!user) {
			return res.status(404).json(standardResponse(false, "User not found"));
		}
		if (!user.passwordHash) {
			return res
				.status(403)
				.json(
					standardResponse(
						false,
						"Password login not available for this account",
					),
				);
		}
		const isPasswordValid = await clientUserUtils.comparePassword(
			password,
			user.passwordHash,
		);
		if (!isPasswordValid) {
			return res.status(401).json(standardResponse(false, "Invalid password"));
		}
		if (user.isDeleted) {
			return res
				.status(400)
				.json(
					standardResponse(false, "Account already scheduled for deletion"),
				);
		}

		await userModel.updateUser(
			clientId,
			userId,
			toTenantMutation(clientUserUtils.buildSoftDeletePatch()),
		);
		await clientSessionModel.deleteMany({ clientId, userId: user._id });

		return res
			.status(200)
			.json(
				standardResponse(
					true,
					`Account scheduled for deletion. You can recover it within ${AUTH_CONSTANTS.SOFT_DELETE_GRACE_PERIOD_DAYS} days.`,
				),
			);
	} catch (error) {
		next(error);
	}
}

// ─── Recover Account ──────────────────────────────────────────────────────────
// Unauthenticated. Sends OTP to registered email.
// Completed via /verify?purpose=ac-re.

export async function recoverAccountController(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	userModel: UserModel,
) {
	try {
		const { email }: z.infer<typeof RecoverAccountSchema> = req.body;
		const clientId = req.apiOwnerId!;

		const user = await userModel.findByEmail(clientId, email);

		// Generic responses in every branch prevent email enumeration and
		// disclose neither whether the email is registered nor its deletion
		// state (mirrors initiateForgotPasswordController). OTP only goes out
		// when the account is actually scheduled for deletion.
		if (!user || !user.isDeleted) {
			return res
				.status(200)
				.json(
					standardResponse(
						true,
						"If this account is scheduled for deletion, an OTP has been sent to your email.",
					),
				);
		}

		const result = await sendAndStoreOTP(
			clientId,
			email,
			CLIENT_OTP_PURPOSES.ACCOUNT_RECOVERY,
			user._id.toString(),
			"accountRecovery",
		);
		if (!result.success) {
			return res.status(503).json(standardResponse(false, result.message!));
		}

		return res
			.status(200)
			.json(
				standardResponse(
					true,
					"If this account is scheduled for deletion, an OTP has been sent to your email.",
				),
			);
	} catch (error) {
		next(error);
	}
}
