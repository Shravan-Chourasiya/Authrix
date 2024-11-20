import jwt, { type JwtPayload } from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { config } from "../../../configs/app.config.js";
import type { NextFunction, Request, Response } from "express";
import {
	emailPurposeMapper as _emailPurposeMapper,
	sendAndStoreOTP,
	AUTH_OTP_PURPOSES,
	OTP_PREFIX,
	generateTOTPSecret,
	RequestWithUser,
	issueTokensAndCreateSession,
	hashPassword,
	encryptSecret,
	decryptSecret,
	verifyTOTPWithStep,
	generateBackupCodes,
	findBackupCodeIndex,
	hashBackupCode,
	isSecretEncrypted,
} from "../utils/authcontroller.utils.js";
import { generateCsrfToken } from "../../../middlewares/csrf.middleware.js";
import { sendCsrfResponse } from "../../../utils/apiResponse.utils.js";
import {
	getCookieOptions,
	getClearCookieOptions,
} from "../../../utils/cookieOptions.utils.js";
import * as z from "zod";
import crypto from "crypto";
import { v4 as uuidv4 } from "uuid";
import { AUTH_CONSTANTS } from "../../../constants.js";
import { DUMMY_PASSWORD_HASH } from "../../../utils/dummyHash.utils.js";
import type {
	otpResendSchema,
	loginDeleteRecoverAccSchema,
	otpSchema,
	registerSchema,
	usernameSchema,
	updateDetailsSchema,
	phoneVerificationSchema,
	profileUpdateSchema,
	emailSchema as _emailSchema,
	twoFALoginVerifySchema,
	disable2FASchema,
	regenerateBackupCodesSchema,
	forgotPasswordResetSchema,
} from "../../../libs/zod/auth.zodschema.js";
import { otpService } from "../../../services/redisotp.service.js";
import { redisClient } from "../../../configs/redis.init.js";
import { sendVerificationSMS } from "../../../services/twilio.service.js";
import { RequestWithFileUrl } from "../../../middlewares/fileupload.middleware.js";
import {
	UserDocument,
	UserStaticMethods,
} from "../../../types/mongoModels/user.type.js";
import {
	SessionDocument as _SessionDocument,
	SessionStaticMethods,
} from "../../../types/mongoModels/session.type.js";
import { Model } from "mongoose";
import { generateOTP } from "../../../utils/nodemailer.utils.js";
import { standardResponse } from "../../../utils/apiResponse.utils.js";

export async function registerController(
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
) {
	const { username, email, password }: z.infer<typeof registerSchema> =
		req.body;
	try {
		const existingUser: UserDocument | null = await userModel.findOne({
			email,
			isVerified: true,
		});
		if (existingUser) {
			// AUTH-M5: generic response — don't reveal whether the email is
			// already registered.
			return res.status(200).json({
				message:
					"If this email can be used, we sent a verification code. Please check your email.",
			});
		}
		const existingUnverifiedUser: UserDocument | null = await userModel.findOne(
			{ email, isVerified: false },
		);
		if (existingUnverifiedUser) {
			// AUTH-C2: overwrite stored password hash so attacker's password
			// can't be used after real owner verifies (AUTH-M4: hashPassword).
			const newHash = await hashPassword(password);
			await existingUnverifiedUser.updateOne({ passwordHash: newHash });
			const result = await sendAndStoreOTP(
				existingUnverifiedUser.email,
				AUTH_OTP_PURPOSES.VERIFY_EMAIL_REGISTER,
				existingUnverifiedUser._id.toString(),
				"resendOtp",
			);
			if (!result.success) {
				return res.status(503).json({ message: result.message });
			}
			return res.status(200).json({
				message:
					"If this email can be used, we sent a verification code. Please check your email.",
			});
		}
		// AUTH-M4: hash explicitly via hashPassword() — no longer rely on the
		// pre-save hook's $2 heuristic.
		const passwordHash = await hashPassword(password);
		const user = await userModel.create([{ username, email, passwordHash }]);
		if (!user) {
			return res
				.status(503)
				.json({ message: "User Not Registered.Please try again Later!" });
		}
		const result = await sendAndStoreOTP(
			email,
			AUTH_OTP_PURPOSES.VERIFY_EMAIL_REGISTER,
			String(user[0]?._id.toString()),
			"verifyEmailOR",
		);
		if (!result.success) {
			return res.status(503).json({ message: result.message });
		}
		// AUTH-M5: generic response — same message as the existing-user cases.
		return res.status(200).json({
			message:
				"If this email can be used, we sent a verification code. Please check your email.",
		});
	} catch (error) {
		next(error);
	}
}

export async function loginController(
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
	sessionModel: SessionStaticMethods,
) {
	const { email, password }: z.infer<typeof loginDeleteRecoverAccSchema> =
		req.body;
	try {
		if (req.cookies.acToken) {
			return res.status(400).json({
				message:
					"Already Logged In! Please Logout from current session to login again!",
			});
		}

		const isUser: UserDocument | null = await userModel
			.findOne({ email })
			.select("+passwordHash");

		// AUTH-M5: Run bcrypt compare BEFORE any account-state checks.
		// This prevents timing-based enumeration (bcrypt compare takes ~280ms;
		// checking account state before it would return instantly for locked/deleted accounts).
		const hashToCompare = isUser?.passwordHash ?? DUMMY_PASSWORD_HASH;
		const isPasswordCorrect = await bcrypt.compare(password, hashToCompare);

		if (!isUser || !isPasswordCorrect) {
			// Only increment failure counters if the user exists AND is not already locked.
			if (isUser && !isUser.isLocked) {
				const updated = await userModel.findOneAndUpdate(
					{ _id: isUser._id },
					{
						$inc: { failedLoginAttempts: 1 },
						$set: { lastFailedLoginAt: new Date() },
					},
					{ new: true },
				);
				if (updated) {
					const lockSet: Record<string, unknown> = {};
					if (
						updated.failedLoginAttempts >=
						AUTH_CONSTANTS.FAILED_LOGIN_THRESHOLD_PERM_LOCK
					) {
						lockSet.status = "suspended";
						lockSet.accountLockedUntil = new Date(
							Date.now() + AUTH_CONSTANTS.PERM_LOCK_DURATION_MS,
						);
					} else if (
						updated.failedLoginAttempts >=
						AUTH_CONSTANTS.FAILED_LOGIN_THRESHOLD_TEMP_LOCK
					) {
						lockSet.accountLockedUntil = new Date(
							Date.now() + AUTH_CONSTANTS.TEMP_LOCK_DURATION_MS,
						);
					} else if (
						updated.failedLoginAttempts >=
						AUTH_CONSTANTS.FAILED_LOGIN_THRESHOLD_LOCK
					) {
						lockSet.accountLockedUntil = new Date(
							Date.now() + AUTH_CONSTANTS.LOCK_DURATION_MS,
						);
					}
					if (Object.keys(lockSet).length > 0) {
						await userModel.updateOne({ _id: isUser._id }, { $set: lockSet });
					}
				}
			}
			return res.status(401).json({ message: "Invalid email or password." });
		}

		// Password is correct — now check account state
		if (isUser.isLocked) {
			return res
				.status(403)
				.json({ message: "Account is temporarily locked. Try again later." });
		}
		if (isUser.status === "suspended") {
			return res
				.status(403)
				.json({ message: "Account is suspended. Contact support." });
		}
		if (isUser.isBlackListed) {
			return res
				.status(403)
				.json({ message: "Account is suspended. Contact support." });
		}
		if (isUser.isDeleted) {
			return res.status(403).json({
				message:
					"Account Scheduled for Deletion! Complete Account Recovery Procedure to recover your account!",
			});
		}

		if (!isUser.isVerified) {
			// AUTH-M7: don't count correct password on unverified as a failure; send OTP
			await sendAndStoreOTP(
				isUser.email,
				AUTH_OTP_PURPOSES.VERIFY_EMAIL_REGISTER,
				isUser._id.toString(),
				"resendOtp",
			);
			return res.status(403).json({
				message:
					"Email not verified. A new verification code has been sent to your email.",
			});
		}

		const devId = req.cookies.devid ?? uuidv4();
		if (isUser.is2FAEnabled) {
			// AUTH-M2a: single-use temp token — store jti in Redis so the
			// verify endpoint can enforce one-time use.
			const tempJti = crypto.randomBytes(16).toString("hex");
			const tempToken = jwt.sign(
				{ id: isUser._id, type: "temp" },
				config.TEMP_TOKEN_JWT_SECRET,
				{
					expiresIn: "10m",
					jwtid: tempJti,
					issuer: "authrix",
					audience: "authrix-2fa",
				},
			);
			await redisClient.setex(
				`2fa:temp:${tempJti}`,
				600,
				isUser._id.toString(),
			);
			res.cookie("devid", devId, getCookieOptions("devid"));
			res.cookie("tempToken", tempToken, getCookieOptions("tempToken"));
			return res.status(200).json({
				success: true,
				twoFARequired: true,
				message: "Enter your 2FA code to complete login",
			});
		}
		return issueTokensAndCreateSession(
			req,
			res,
			next,
			sessionModel,
			isUser,
			devId,
		);
	} catch (error) {
		next(error);
	}
}

export async function tokenRotationController(
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
	sessionModel: SessionStaticMethods,
) {
	try {
		const rfToken = req.cookies.rfToken;
		if (!rfToken) {
			return res.status(400).json({ message: "Refresh Token Not Found !" });
		}

		const ISS = "authrix";
		const AUD = "authrix-client";

		const rfTokenDecoded = jwt.verify(
			rfToken,
			config.REFRESH_TOKEN_JWT_SECRET,
			{
				algorithms: ["HS256"],
				issuer: ISS,
				audience: AUD,
			},
		) as JwtPayload;

		if (!rfTokenDecoded || rfTokenDecoded.type !== "refresh") {
			return res.status(400).json({ message: "Invalid Refresh Token !" });
		}

		const presentedJtiHash = crypto
			.createHash("sha256")
			.update(rfTokenDecoded.jti ?? "")
			.digest("hex");
		const newJti = crypto.randomBytes(32).toString("hex");
		const tokenFamily = crypto.randomBytes(16).toString("hex");
		const csrfToken = generateCsrfToken();
		const sevenDaysFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

		const session = await (sessionModel as any).findOneAndUpdate(
			{
				userId: rfTokenDecoded.id,
				deviceId: rfTokenDecoded.deviceId,
				tokenFamily: rfTokenDecoded.tokenFamily,
				refreshJtiHash: presentedJtiHash,
				isRevoked: false,
			},
			{
				$set: {
					refreshJtiHash: crypto
						.createHash("sha256")
						.update(newJti)
						.digest("hex"),
					tokenFamily,
					csrfToken,
					isRevoked: false,
					refreshTokenExpiresAt: sevenDaysFromNow,
					lastActivityAt: new Date(),
				},
			},
			{ new: true },
		);

		if (!session) {
			await (sessionModel as any).findOneAndUpdate(
				{ userId: rfTokenDecoded.id, deviceId: rfTokenDecoded.deviceId },
				{ $set: { isRevoked: true, status: "revoked", revokedAt: new Date() } },
			);
			res.clearCookie("rfToken", getClearCookieOptions("rfToken"));
			res.clearCookie("acToken", getClearCookieOptions("acToken"));
			return res.status(401).json({
				message: "Security alert: session revoked. Please login again.",
			});
		}

		const user: UserDocument | null = await userModel.findOne({
			_id: rfTokenDecoded.id,
		});
		if (!user) {
			return res
				.status(422)
				.json({ message: "Error Occured in User Validation !" });
		}

		const acToken = jwt.sign(
			{ id: user._id, sessionId: session._id.toString(), type: "access" },
			config.ACCESS_TOKEN_JWT_SECRET,
			{ expiresIn: "10m", issuer: ISS, audience: AUD },
		);
		const newRfToken = jwt.sign(
			{
				id: user._id,
				tokenFamily,
				deviceId: session.deviceId,
				type: "refresh",
			},
			config.REFRESH_TOKEN_JWT_SECRET,
			{ expiresIn: "7d", jwtid: newJti, issuer: ISS, audience: AUD },
		);

		res.cookie("rfToken", newRfToken, getCookieOptions("rfToken"));
		res.cookie("acToken", acToken, getCookieOptions("acToken"));
		return sendCsrfResponse(req, res, csrfToken, 200, {
			message: "AccessToken Refreshed Successfully !",
		});
	} catch (error) {
		next(error);
	}
}

export async function logoutController(
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
	sessionModel: SessionStaticMethods,
) {
	try {
		const rfToken = req.cookies.rfToken;
		if (!rfToken) {
			return res.status(400).json({ message: "Refresh Token Not Found !" });
		}

		const rfTokenDecoded = jwt.verify(
			rfToken,
			config.REFRESH_TOKEN_JWT_SECRET,
			{
				algorithms: ["HS256"],
				issuer: "authrix",
				audience: "authrix-client",
			},
		) as JwtPayload;

		const presentedJtiHash = crypto
			.createHash("sha256")
			.update(rfTokenDecoded.jti ?? "")
			.digest("hex");

		const session = await (sessionModel as any).findOneAndUpdate(
			{
				userId: rfTokenDecoded.id,
				deviceId: rfTokenDecoded.deviceId,
				refreshJtiHash: presentedJtiHash,
				isRevoked: false,
			},
			{ $set: { isRevoked: true, status: "revoked", revokedAt: new Date() } },
			{ new: true },
		);
		if (!session) {
			return res.status(400).json({
				message: "Refresh token is invalid or revoked | Session not found",
			});
		}

		const user: UserDocument | null = await userModel.findById(
			rfTokenDecoded.id,
		);
		if (user && user.activeSessions > 0) {
			user.activeSessions -= 1;
			await user.save();
		}
		res.clearCookie("rfToken", {
			httpOnly: true,
			secure: true,
			sameSite: "none",
		});
		res.clearCookie("acToken", {
			httpOnly: true,
			secure: true,
			sameSite: "none",
		});
		return res.status(200).json({ message: "User Logged Out Successfully !" });
	} catch (error) {
		next(error);
	}
}

export async function updateDetailsController(
	req: RequestWithFileUrl & RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
) {
	try {
		const {
			fieldToUpdate,
			newValue,
			password,
		}: z.infer<typeof updateDetailsSchema> = req.body;
		if (!req.userID) return res.status(401).json({ message: "Unauthorized" });
		const user: UserDocument | null = await userModel
			.findById(req.userID)
			.select("+passwordHash +lastPassword");
		if (!user) return res.status(404).json({ message: "User Not Found!" });
		const isPasswordCorrect = await user.comparePassword(password);
		if (!isPasswordCorrect) {
			return res.status(403).json({ message: "Invalid Password.Try Again!" });
		}
		switch (fieldToUpdate) {
			case "username":
				await user.updateOne({
					username: newValue as z.infer<typeof usernameSchema>,
				});
				return res
					.status(200)
					.json({ message: "Username updated successfully!" });
			case "email": {
				const result = await sendAndStoreOTP(
					user.email,
					AUTH_OTP_PURPOSES.VERIFY_CURRENT_EMAIL,
					user._id.toString(),
					"verifyCurrentEmail",
					newValue,
				);
				if (!result.success) {
					return res.status(503).json({ message: result.message });
				}
				break;
			}
			case "password": {
				// AUTH-M3: check reuse with plaintext BEFORE sending the OTP.
				const isReused = await user.isPasswordReused(newValue);
				if (isReused) {
					return res
						.status(400)
						.json({ message: "New password cannot be same as last password!" });
				}
				// AUTH-M4: hash via the shared hashPassword() util.
				const newPasswordHash = await hashPassword(newValue);
				const result = await sendAndStoreOTP(
					user.email,
					AUTH_OTP_PURPOSES.RESET_PASSWORD,
					user._id.toString(),
					"resetPassword",
					newPasswordHash,
				);
				if (!result.success) {
					return res.status(503).json({ message: result.message });
				}
				break;
			}
			default:
				return res.status(400).json({ message: "Invalid Field to Update!" });
		}
		return res.status(200).json({
			message:
				"OTP sent to your current email! Verify via /verify?purpose=ve-em-cu",
		});
	} catch (error) {
		next(error);
	}
}

export async function updateProfile(
	req: RequestWithFileUrl & RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
) {
	try {
		const { newValue }: z.infer<typeof profileUpdateSchema> = req.body;
		const fileUrl = req.fileUrl;
		if (!req.userID) return res.status(401).json({ message: "Unauthorized" });
		const user: UserDocument | null = await userModel.findOne({
			_id: req.userID,
		});
		if (!user) return res.status(404).json({ message: "User Not Found!" });
		const profileUpdationDetails = {
			...user.profile,
			...newValue,
			...(fileUrl && { avatarUrl: fileUrl }),
		};
		user.profile = profileUpdationDetails;
		await user.save();
		return res.status(200).json({
			message: "Profile updated successfully!",
			data: { profile: user.profile, avatarUrl: user.profile?.avatarUrl },
		});
	} catch (error) {
		next(error);
	}
}

export async function deleteAccountController(
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
) {
	try {
		const acToken = req.cookies.acToken;
		if (!acToken) {
			return res
				.status(400)
				.json({ message: "Access Token Not Found | Unauthorised !" });
		}
		const { email, password }: z.infer<typeof loginDeleteRecoverAccSchema> =
			req.body;
		const user: UserDocument | null = await userModel
			.findOne({ email })
			.select("+passwordHash");
		if (!user) return res.status(404).json({ message: "User Not Found!" });
		const isPasswordCorrect = await user.comparePassword(password);
		if (!isPasswordCorrect) {
			return res.status(403).json({ message: "Invalid Password.Try Again!" });
		}
		if (user.isDeleted) {
			return res
				.status(400)
				.json({ message: "Account Already Scheduled to be Deleted!" });
		}
		await user.softDelete(user._id.toString());
		await user.save();
		return res.status(200).json({
			message:
				"Account Scheduled to be Deleted! To recover Your Account ,Complete Account Recovery Procedure within 30 days !",
		});
	} catch (error) {
		next(error);
	}
}

export async function recoverDeletedAccountController(
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
	_sessionModel: SessionStaticMethods,
) {
	try {
		const { email, password }: z.infer<typeof loginDeleteRecoverAccSchema> =
			req.body;
		const user: UserDocument | null = await userModel
			.findOne({ email })
			.select("+passwordHash");
		if (!user) return res.status(404).json({ message: "User Not Found!" });
		const isPasswordCorrect = await user.comparePassword(password);
		if (!isPasswordCorrect) {
			return res.status(403).json({ message: "Invalid Password.Try Again!" });
		}
		if (!user.isDeleted) {
			return res
				.status(400)
				.json({ message: "Account is not Scheduled to be Deleted!" });
		}
		const result = await sendAndStoreOTP(
			user.email,
			AUTH_OTP_PURPOSES.ACCOUNT_RECOVERY,
			user._id.toString(),
			"accountRecovery",
		);
		if (!result.success) {
			return res.status(503).json({ message: result.message });
		}
		return res.status(200).json({
			message:
				"OTP Sent to your Email! Complete OTP Verification to recover your account!",
		});
	} catch (error) {
		next(error);
	}
}

export async function getUserAccountController(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
) {
	try {
		if (!req.userID) return res.status(401).json({ message: "Unauthorized" });
		const user: UserDocument | null = await userModel.findOne({
			_id: req.userID,
		});
		if (!user) return res.status(404).json({ message: "User Not Found!" });
		if (user.isDeleted) {
			return res.status(400).json({
				message:
					"Account Scheduled for Deletion! Complete Account Recovery Procedure to recover your account!",
			});
		}
		return res.status(200).json({
			message: "User Account Details Fetched Successfully!",
			data: {
				username: user.username,
				email: user.email,
				status: user.status,
				role: user.role,
				avatarUrl: user.profile?.avatarUrl,
			},
		});
	} catch (error) {
		next(error);
	}
}

export async function verificationController(
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
	sessionModel: SessionStaticMethods,
) {
	try {
		const { otp, email }: z.infer<typeof otpSchema> = req.body;
		const purposeValue = req.query.purpose;
		if (!purposeValue || typeof purposeValue !== "string") {
			return res.status(400).json({ message: "OTP purpose is required!" });
		}
		if (purposeValue === AUTH_OTP_PURPOSES.VERIFY_EMAIL_REGISTER) {
			const otpResult = await otpService.verifyOTP(
				email,
				otp,
				AUTH_OTP_PURPOSES.VERIFY_EMAIL_REGISTER,
				OTP_PREFIX,
			);
			if (!otpResult.success) {
				return res.status(400).json({ message: otpResult.message });
			}
			const userId = otpResult.userId;
			if (!userId) {
				return res.status(400).json({
					message:
						"Invalid OTP verification attempt. Please try registering after some time.",
				});
			}
			const user: UserDocument | null = await userModel.findOne({
				_id: userId,
			});
			if (!user) return res.status(404).json({ message: "User Not Found!" });
			if (user.isVerified) {
				return res.status(400).json({ message: "Email Already Verified!" });
			}
			// AUTH-M8: bind the password at verify time, not at register time.
			// The person who proves inbox control sets the final password.
			const { password: verifyPassword } = req.body as { password?: unknown };
			if (!verifyPassword || typeof verifyPassword !== "string") {
				return res
					.status(400)
					.json({ message: "Password is required to complete registration." });
			}
			const { passwordSchema: pwSchema } =
				await import("../../../libs/zod/auth.zodschema.js");
			const pwResult = pwSchema.safeParse(verifyPassword);
			if (!pwResult.success) {
				return res.status(400).json({
					message:
						pwResult.error.issues[0]?.message || "Invalid password format.",
				});
			}
			user.passwordHash = await hashPassword(verifyPassword);
			user.lastPasswordChangedAt = new Date();
			user.isVerified = true;
			await user.save();
			return res.status(200).json({
				message:
					"Email Verified Successfully! You can now login to your account!",
			});
		} else if (purposeValue === AUTH_OTP_PURPOSES.VERIFY_CURRENT_EMAIL) {
			const otpResult = await otpService.verifyOTP(
				email,
				otp,
				AUTH_OTP_PURPOSES.VERIFY_CURRENT_EMAIL,
				OTP_PREFIX,
			);
			if (!otpResult.success) {
				return res.status(400).json({ message: otpResult.message });
			}
			if (!otpResult.newValue || !otpResult.userId) {
				return res.status(400).json({
					message: "Invalid OTP data. Please restart the email update process.",
				});
			}
			const sendResult = await sendAndStoreOTP(
				otpResult.newValue,
				AUTH_OTP_PURPOSES.VERIFY_NEW_EMAIL,
				otpResult.userId,
				"verifyEmailUP",
			);
			if (!sendResult.success) {
				return res.status(503).json({ message: sendResult.message });
			}
			return res.status(200).json({
				message:
					"Current email verified! OTP sent to your new email. Complete verification to update.",
			});
		} else if (purposeValue === AUTH_OTP_PURPOSES.VERIFY_NEW_EMAIL) {
			const otpResult = await otpService.verifyOTP(
				email,
				otp,
				AUTH_OTP_PURPOSES.VERIFY_NEW_EMAIL,
				OTP_PREFIX,
			);
			if (!otpResult.success) {
				return res.status(400).json({ message: otpResult.message });
			}
			if (!otpResult.userId) {
				return res.status(400).json({
					message: "Invalid OTP data. Please restart the email update process.",
				});
			}
			const user: UserDocument | null = await userModel.findById(
				otpResult.userId,
			);
			if (!user) return res.status(404).json({ message: "User Not Found!" });
			user.email = email;
			await user.save();
			return res.status(200).json({ message: "Email updated successfully!" });
		} else if (purposeValue === AUTH_OTP_PURPOSES.RESET_PASSWORD) {
			const otpResult = await otpService.verifyOTP(
				email,
				otp,
				AUTH_OTP_PURPOSES.RESET_PASSWORD,
				OTP_PREFIX,
			);
			if (!otpResult.success) {
				return res.status(400).json({ message: otpResult.message });
			}
			if (!otpResult.newValue || !otpResult.userId) {
				return res.status(400).json({
					message:
						"Invalid OTP data. Please restart the password reset process.",
				});
			}
			const user: UserDocument | null = await userModel
				.findOne({
					_id: otpResult.userId,
				})
				.select("+passwordHash +lastPassword");
			if (!user) return res.status(404).json({ message: "User Not Found!" });
			// AUTH-M3: reuse was already checked in updateDetailsController with
			// the plaintext password. Here we just store the previous hash and
			// apply the new one (otpResult.newValue is already a bcrypt hash).
			user.lastPassword = user.passwordHash;
			user.passwordHash = otpResult.newValue;
			user.lastPasswordChangedAt = new Date();
			await sessionModel.revokeAllUserSessions(
				user._id.toString(),
				"Password Reset",
			);
			await user.save();
			return res.status(200).json({
				message:
					"Password Updated Successfully! You can now login to your account!",
			});
		} else if (purposeValue === AUTH_OTP_PURPOSES.FORGOT_PASSWORD) {
			const otpResult = await otpService.verifyOTP(
				email,
				otp,
				AUTH_OTP_PURPOSES.FORGOT_PASSWORD_INIT,
				OTP_PREFIX,
			);
			if (!otpResult.success) {
				return res.status(400).json({ message: otpResult.message });
			}
			if (!otpResult.userId) {
				return res
					.status(400)
					.json({ message: "Invalid OTP verification attempt." });
			}
			// AUTH-C1: single-use reset token — never return userId to client
			const rawToken = crypto.randomBytes(32).toString("base64url");
			const tokenHash = crypto
				.createHash("sha256")
				.update(rawToken)
				.digest("hex");
			await redisClient.setex(`reset:${tokenHash}`, 600, otpResult.userId);
			return res.status(200).json({
				message: "OTP verified. Use the resetToken to set your new password.",
				data: { resetToken: rawToken },
			});
		} else if (purposeValue === AUTH_OTP_PURPOSES.ACCOUNT_RECOVERY) {
			const otpResult = await otpService.verifyOTP(
				email,
				otp,
				AUTH_OTP_PURPOSES.ACCOUNT_RECOVERY,
				OTP_PREFIX,
			);
			if (!otpResult.success) {
				return res.status(400).json({ message: otpResult.message });
			}
			if (!otpResult.userId) {
				return res.status(400).json({
					message: "Invalid OTP verification attempt. Please try again.",
				});
			}
			const user: UserDocument | null = await userModel.findOne({
				_id: otpResult.userId,
				isDeleted: true,
			});
			if (!user) return res.status(404).json({ message: "User Not Found!" });
			if (user.status === "active") {
				return res
					.status(400)
					.json({ message: "Account is already recovered!" });
			}
			await user.restore();
			await user.save();
			return res.status(200).json({
				message:
					"Account Recovered Successfully! You can now login to your account!",
			});
		} else {
			return res
				.status(403)
				.json({ message: "Invalid Access for Verification API!" });
		}
	} catch (error) {
		next(error);
	}
}

export async function resendOtpController(
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
) {
	try {
		const purpose = req.query.purpose;
		const { email }: z.infer<typeof otpResendSchema> = req.body;
		if (!purpose || typeof purpose !== "string") {
			return res.status(400).json({ message: "OTP purpose is required!" });
		}
		const user: UserDocument | null = await userModel.findOne({ email });
		if (!user) return res.status(404).json({ message: "User Not Found!" });
		const result = await sendAndStoreOTP(
			email,
			purpose,
			user._id.toString(),
			"resendOtp",
		);
		if (!result.success) {
			return res.status(503).json({ message: result.message });
		}
		return res
			.status(200)
			.json({ message: "OTP resent successfully! Please check your email." });
	} catch (error) {
		next(error);
	}
}

export async function setPhoneNumberController(
	req: Request,
	res: Response,
	next: NextFunction,
) {
	try {
		const { phoneNumber } = req.body;
		const otp = generateOTP();
		const otpStoreResult = await otpService.storeOTP(
			phoneNumber,
			otp,
			"phoneVerification",
		);
		if (!otpStoreResult.success) {
			return res.status(500).json({
				message:
					otpStoreResult.message ||
					"Failed to store OTP. Please try again later.",
			});
		}
		await sendVerificationSMS(phoneNumber, otp);
		return res.status(200).json({
			message:
				"Phone number verification initiated! Please check your phone for the verification code.",
		});
	} catch (error) {
		next(error);
	}
}

export async function verifyPhoneController(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
) {
	try {
		const { phoneNumber, otp }: z.infer<typeof phoneVerificationSchema> =
			req.body;
		const result = await otpService.verifyOTP(
			phoneNumber,
			otp,
			"phoneVerification",
		);
		if (!result.success) {
			return res.status(400).json({ message: result.message });
		}
		const user: UserDocument | null = await userModel.findById(req.userID);
		if (!user) {
			return res
				.status(404)
				.json(
					standardResponse(
						false,
						"User Not Found! | Failed to verify phone number.",
						null,
					),
				);
		}
		user.isPhoneVerified = true;
		user.phone = phoneNumber;
		await user.save();
		return res.status(200).json({ message: "Phone verification successful!" });
	} catch (error) {
		next(error);
	}
}

export async function forgotPasswordResetController(
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
	sessionModel: SessionStaticMethods,
) {
	try {
		const {
			resetToken,
			newPassword,
		}: z.infer<typeof forgotPasswordResetSchema> = req.body;
		const tokenHash = crypto
			.createHash("sha256")
			.update(resetToken)
			.digest("hex");
		// AUTH-C1: GET first to validate without consuming — only GETDEL if everything passes.
		const userId = await redisClient.get(`reset:${tokenHash}`);
		if (!userId) {
			return res
				.status(400)
				.json({ message: "Reset token is invalid or has expired." });
		}
		const user: UserDocument | null = await userModel
			.findById(userId)
			.select("+passwordHash +lastPassword");
		if (!user) return res.status(404).json({ message: "User Not Found!" });
		// AUTH-M3: check reuse with the PLAINTEXT password, not the hash.
		const isSameAsOldPassword = await user.isPasswordReused(newPassword);
		if (isSameAsOldPassword) {
			return res
				.status(400)
				.json({ message: "New password cannot be same as last password!" });
		}
		// Atomically consume the token — if null, it was used in a parallel request.
		const consumedUserId = await redisClient.getdel(`reset:${tokenHash}`);
		if (!consumedUserId || consumedUserId !== userId) {
			return res
				.status(400)
				.json({ message: "Reset token is invalid or has expired." });
		}
		// AUTH-M3: store the previous hash so future reuse checks work.
		// AUTH-M4: hash via the shared hashPassword() util.
		user.lastPassword = user.passwordHash;
		const newPasswordHash = await hashPassword(newPassword);
		user.passwordHash = newPasswordHash;
		user.lastPasswordChangedAt = new Date();
		await sessionModel.revokeAllUserSessions(
			user._id.toString(),
			"Forgot Password Reset",
		);
		await otpService.invalidateOTP(
			user.email,
			AUTH_OTP_PURPOSES.FORGOT_PASSWORD_INIT,
			OTP_PREFIX,
		);
		await user.save();
		return res
			.status(200)
			.json({ message: "Password reset successfully! You can now login." });
	} catch (error) {
		next(error);
	}
}

export async function forgotPasswordEmailController(
	req: Request,
	res: Response,
	next: NextFunction,
	userModel: Model<UserDocument, UserStaticMethods>,
) {
	try {
		const { email } = req.body;
		if (!email) return res.status(400).json({ message: "Email is required!" });
		const user: UserDocument | null = await userModel.findOne({ email });
		// AUTH-M5: generic response — don't reveal whether the email is
		// registered.
		if (!user) {
			return res.status(200).json({
				message:
					"If an account exists for this email, an OTP has been sent to reset your password.",
			});
		}
		const result = await sendAndStoreOTP(
			email,
			AUTH_OTP_PURPOSES.FORGOT_PASSWORD_INIT,
			user._id.toString(),
			"resetPassword",
		);
		if (!result.success) {
			return res.status(503).json({ message: result.message });
		}
		return res.status(200).json({
			message:
				"If an account exists for this email, an OTP has been sent to reset your password.",
		});
	} catch (error) {
		next(error);
	}
}

export const enable2FAController = async (
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
) => {
	try {
		const id = req.userID;
		if (!id) {
			return res
				.status(400)
				.json(standardResponse(false, "User ID not found in request", null));
		}
		const user = await userModel.findById(id);
		if (!user) {
			return res
				.status(404)
				.json(standardResponse(false, "User Not Found", null));
		}
		if (user.is2FAEnabled) {
			return res.status(409).json({ message: "2FA is already enabled." });
		}
		const twoFaQrData = await generateTOTPSecret(user.email);
		if (!twoFaQrData) {
			return res
				.status(500)
				.json(
					standardResponse(
						false,
						"Failed To generate qr! please try again later.",
					),
				);
		}
		// AUTH-M2f: encrypt the TOTP secret at rest (AES-256-GCM).
		user.pending2FASecret = encryptSecret(twoFaQrData.base32);
		await user.save();
		return res.status(201).json(
			standardResponse(true, "Successfully created qr code for 2FA.", {
				qrCodeDataURL: twoFaQrData.qrCodeDataURL,
			}),
		);
	} catch (error: unknown) {
		next(error);
	}
};

export const verify2FAController = async (
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
	sessionModel: SessionStaticMethods,
) => {
	try {
		const tempToken = req.cookies.tempToken;
		if (!tempToken) {
			return res.status(400).json({ message: "Temporary Token Not Found !" });
		}
		const decodedTempToken = jwt.verify(
			tempToken,
			config.TEMP_TOKEN_JWT_SECRET,
			{
				algorithms: ["HS256"],
				issuer: "authrix",
				audience: "authrix-2fa",
			},
		) as JwtPayload;
		if (!decodedTempToken || decodedTempToken.type !== "temp") {
			return res.status(400).json({ message: "Invalid Temporary Token !" });
		}

		// AUTH-M2a: reject temp tokens whose jti is not in Redis (single-use).
		const tempJti = decodedTempToken.jti;
		if (!tempJti) {
			return res.status(400).json({ message: "Invalid Temporary Token !" });
		}
		const storedId = await redisClient.get(`2fa:temp:${tempJti}`);
		if (!storedId) {
			return res
				.status(401)
				.json({ message: "2FA session expired. Please login again." });
		}

		const id = decodedTempToken.id;
		if (!id || storedId !== String(id)) {
			return res
				.status(401)
				.json({ message: "2FA session expired. Please login again." });
		}

		const { token, backupCode } = req.body as z.infer<
			typeof twoFALoginVerifySchema
		>;
		if (!token && !backupCode) {
			return res
				.status(400)
				.json(
					standardResponse(
						false,
						"Either a TOTP token or a backup code is required",
						null,
					),
				);
		}

		const user = await userModel
			.findById(id)
			.select("+twoFASecret +twoFALastStep +backupCodes");
		if (!user) {
			return res
				.status(404)
				.json(standardResponse(false, "User Not found", null));
		}
		if (!user.is2FAEnabled || !user.twoFASecret) {
			return res.status(400).json({ message: "2FA not enabled" });
		}

		// AUTH-M2f: decrypt the secret for verification.  If it's still
		// plaintext (legacy), re-encrypt and persist after this block.
		const secret = decryptSecret(user.twoFASecret);
		const needsReEncryption = !isSecretEncrypted(user.twoFASecret);

		const deviceId = req.cookies.devid;
		if (!deviceId) {
			return res
				.status(400)
				.json(standardResponse(false, "Device ID not found in request", null));
		}

		// ── Backup code path (AUTH-M2d) ────────────────────────────────────
		if (backupCode) {
			const idx = findBackupCodeIndex(backupCode, user.backupCodes);
			if (idx === -1) {
				// Track failed attempt — delete temp token after 5 failures.
				const attemptsKey = `2fa:attempts:${tempJti}`;
				const attempts = await redisClient.incr(attemptsKey);
				await redisClient.expire(attemptsKey, 600);
				if (attempts >= 5) {
					await redisClient.del(`2fa:temp:${tempJti}`);
					return res
						.status(403)
						.json({ message: "Too many failed attempts. Please login again." });
				}
				return res.status(401).json({ message: "Invalid backup code." });
			}
			const backupCodeHash = hashBackupCode(backupCode);
			const update = await userModel.updateOne(
				{
					_id: user._id,
					is2FAEnabled: true,
					backupCodes: {
						$elemMatch: { hash: backupCodeHash, used: false },
					},
				},
				{
					$set: {
						"backupCodes.$.used": true,
						...(needsReEncryption
							? { twoFASecret: encryptSecret(secret) }
							: {}),
					},
				},
			);
			if (update.modifiedCount !== 1) {
				return res.status(401).json({ message: "Invalid backup code." });
			}
			await redisClient.del(`2fa:temp:${tempJti}`);
			return issueTokensAndCreateSession(
				req,
				res,
				next,
				sessionModel,
				user,
				deviceId,
			);
		}

		// ── TOTP path (AUTH-M2b: replay protection) ─────────────────────────
		if (!token) {
			return res.status(400).json({ message: "TOTP token is required." });
		}
		const totpResult = verifyTOTPWithStep(secret, token);
		if (!totpResult.valid || totpResult.step === undefined) {
			const attemptsKey = `2fa:attempts:${tempJti}`;
			const attempts = await redisClient.incr(attemptsKey);
			await redisClient.expire(attemptsKey, 600);
			if (attempts >= 5) {
				await redisClient.del(`2fa:temp:${tempJti}`);
				return res
					.status(403)
					.json({ message: "Too many failed attempts. Please login again." });
			}
			return res.status(401).json({ message: "Invalid or expired token" });
		}
		// Reject replay: code's time step must be strictly greater than the
		// last accepted step.
		const step = totpResult.step;
		if (step <= (user.twoFALastStep ?? 0)) {
			return res
				.status(401)
				.json({ message: "Code already used. Please wait for a new code." });
		}
		const update = await userModel.updateOne(
			{
				_id: user._id,
				is2FAEnabled: true,
				$or: [
					{ twoFALastStep: { $lt: step } },
					{ twoFALastStep: { $exists: false } },
				],
			},
			{
				$set: {
					twoFALastStep: step,
					...(needsReEncryption ? { twoFASecret: encryptSecret(secret) } : {}),
				},
			},
		);
		if (update.modifiedCount !== 1) {
			return res
				.status(401)
				.json({ message: "Code already used. Please wait for a new code." });
		}
		// AUTH-M2a: single-use — delete the jti from Redis.
		await redisClient.del(`2fa:temp:${tempJti}`);
		return issueTokensAndCreateSession(
			req,
			res,
			next,
			sessionModel,
			user,
			deviceId,
		);
	} catch (error: unknown) {
		next(error);
	}
};

export async function regenerate2FABackupCodesController(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
) {
	try {
		const id = req.userID;
		if (!id) {
			return res
				.status(400)
				.json(standardResponse(false, "User ID not found in request", null));
		}
		const { password, token } = req.body as z.infer<
			typeof regenerateBackupCodesSchema
		>;
		const user = await userModel
			.findById(id)
			.select("+passwordHash +twoFASecret +twoFALastStep");
		if (!user) {
			return res
				.status(404)
				.json(standardResponse(false, "User Not found", null));
		}
		if (!user.is2FAEnabled || !user.twoFASecret) {
			return res.status(400).json({ message: "2FA not enabled" });
		}
		if (!(await bcrypt.compare(password, user.passwordHash))) {
			return res.status(401).json({ message: "Invalid password" });
		}

		const secret = decryptSecret(user.twoFASecret);
		const totpResult = verifyTOTPWithStep(secret, token);
		if (!totpResult.valid || totpResult.step === undefined) {
			return res.status(401).json({ message: "Invalid or expired token" });
		}

		const { codes, hashes } = generateBackupCodes();
		const update = await userModel.updateOne(
			{
				_id: user._id,
				is2FAEnabled: true,
				$or: [
					{ twoFALastStep: { $lt: totpResult.step } },
					{ twoFALastStep: { $exists: false } },
				],
			},
			{
				$set: {
					twoFALastStep: totpResult.step,
					backupCodes: hashes.map((hash) => ({ hash, used: false })),
					...(!isSecretEncrypted(user.twoFASecret)
						? { twoFASecret: encryptSecret(secret) }
						: {}),
				},
			},
		);
		if (update.modifiedCount !== 1) {
			return res
				.status(401)
				.json({ message: "Code already used. Please wait for a new code." });
		}
		return res.status(200).json(
			standardResponse(true, "Backup codes regenerated.", {
				backupCodes: codes,
			}),
		);
	} catch (error: unknown) {
		next(error);
	}
}

export async function disable2FAController(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
) {
	try {
		const id = req.userID;
		if (!id) {
			return res
				.status(400)
				.json(standardResponse(false, "User ID not found in request", null));
		}
		// AUTH-M2e: disabling 2FA requires both password and a valid TOTP.
		const { password, token } = req.body as z.infer<typeof disable2FASchema>;
		if (!password || !token) {
			return res
				.status(400)
				.json(
					standardResponse(false, "Password and TOTP token are required", null),
				);
		}
		const user = await userModel
			.findById(id)
			.select("+passwordHash +twoFASecret +twoFALastStep");
		if (!user) {
			return res
				.status(404)
				.json(standardResponse(false, "User Not found", null));
		}
		if (!user.is2FAEnabled || !user.twoFASecret) {
			return res.status(400).json({ message: "2FA not enabled" });
		}
		// Verify password first.
		const isPasswordCorrect = await bcrypt.compare(password, user.passwordHash);
		if (!isPasswordCorrect) {
			return res.status(401).json({ message: "Invalid password" });
		}
		// AUTH-M2f: decrypt and verify the TOTP code.
		const secret = decryptSecret(user.twoFASecret);
		const totpResult = verifyTOTPWithStep(secret, token);
		if (!totpResult.valid || totpResult.step === undefined) {
			return res.status(401).json({ message: "Invalid or expired token" });
		}
		const update = await userModel.updateOne(
			{
				_id: user._id,
				is2FAEnabled: true,
				$or: [
					{ twoFALastStep: { $lt: totpResult.step } },
					{ twoFALastStep: { $exists: false } },
				],
			},
			{
				$set: {
					twoFASecret: "",
					is2FAEnabled: false,
					twoFA_Options: ["none"],
					twoFALastStep: totpResult.step,
					backupCodes: [],
				},
				$unset: { pending2FASecret: 1 },
			},
		);
		if (update.modifiedCount !== 1) {
			return res
				.status(401)
				.json({ message: "Code already used. Please wait for a new code." });
		}
		return res
			.status(200)
			.json(standardResponse(true, "2FA Disabled Successfully!"));
	} catch (error: unknown) {
		next(error);
	}
}

export const confirm2FAController = async (
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
) => {
	try {
		const id = req.userID;
		if (!id) {
			return res
				.status(400)
				.json(standardResponse(false, "User ID not found in request", null));
		}
		const { token } = (req as any).body;
		if (
			!token ||
			typeof token !== "string" ||
			token.trim() === "" ||
			token.length !== 6
		) {
			return res
				.status(400)
				.json(standardResponse(false, "Token is required", null));
		}
		const user = await userModel.findById(id).select("+pending2FASecret");
		if (!user) {
			return res
				.status(404)
				.json(standardResponse(false, "User Not Found", null));
		}
		if (!user.pending2FASecret) {
			return res
				.status(400)
				.json(standardResponse(false, "No pending 2FA setup found."));
		}
		// AUTH-M2f: decrypt the pending secret for verification.
		const plainSecret = decryptSecret(user.pending2FASecret);
		const totpResult = verifyTOTPWithStep(plainSecret, token);
		if (!totpResult.valid || totpResult.step === undefined) {
			return res
				.status(401)
				.json(standardResponse(false, "Invalid code. Try again."));
		}
		// AUTH-M2d: generate 10 one-time backup codes.  Only hashes are
		// stored; the plaintext codes are returned once to the user.
		const { codes, hashes } = generateBackupCodes();
		const update = await userModel.updateOne(
			{
				_id: user._id,
				is2FAEnabled: false,
				pending2FASecret: user.pending2FASecret,
			},
			{
				$set: {
					twoFASecret: encryptSecret(plainSecret),
					pending2FASecret: null,
					is2FAEnabled: true,
					twoFA_Options: ["authenticator"],
					twoFALastStep: totpResult.step,
					backupCodes: hashes.map((hash) => ({ hash, used: false })),
				},
			},
		);
		if (update.modifiedCount !== 1) {
			return res
				.status(409)
				.json(standardResponse(false, "2FA setup has already been completed."));
		}
		return res.status(200).json(
			standardResponse(true, "2FA enabled successfully.", {
				backupCodes: codes,
			}),
		);
	} catch (error: unknown) {
		next(error);
	}
};
