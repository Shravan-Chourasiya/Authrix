import express from "express";
import * as authControllers from "../modules/auth/controllers/auth.controller.js";
import {
	accessTokenHandlerFunction,
	refreshTokenHandlerFunction,
	strictAuthHandlerFunction,
} from "../middlewares/tokenhandler.middleware.js";
import { ZodValidatorMiddleware } from "../middlewares/zodvalidation.middleware.js";
import {
	loginDeleteRecoverAccSchema,
	otpResendSchema,
	otpSchema,
	registerSchema,
	updateDetailsSchema,
	profileUpdateSchema,
	emailSchema,
	totpSchema,
	twoFALoginVerifySchema,
	disable2FASchema,
	regenerateBackupCodesSchema,
	phoneNumberSchema,
	phoneVerificationSchema,
	forgotPasswordResetSchema,
} from "../libs/zod/auth.zodschema.js";
import {
	authRateLimiter,
	authIpRateLimiter,
	otpGenerationLimiter,
	otpVerificationLimiter,
	profileUpdateLimiter,
	twoFAVerifyLimiter,
} from "../middlewares/ratelimiting.middleware.js";
import { fileUploadMiddleware } from "../middlewares/fileupload.middleware.js";
import { createMiddlewareWrapper } from "../utils/middlewareWrapper.js";
import { asyncErrorHandler } from "../utils/asynchandler.utils.js";

export function createAuthRouter({
	userModel,
	sessionModel,
}: {
	userModel: any;
	sessionModel: any;
}): express.Router {
	const accessTokenHandler = createMiddlewareWrapper(
		sessionModel,
		accessTokenHandlerFunction,
		asyncErrorHandler,
	);
	const refreshTokenHandler = createMiddlewareWrapper(
		sessionModel,
		refreshTokenHandlerFunction,
		asyncErrorHandler,
	);
	const strictAuthHandler = createMiddlewareWrapper(
		sessionModel,
		strictAuthHandlerFunction,
		asyncErrorHandler,
	);
	const router = express.Router();

	router.post(
		"/register",
		authIpRateLimiter,
		authRateLimiter,
		ZodValidatorMiddleware(registerSchema),
		(req, res, next) =>
			authControllers.registerController(req, res, next, userModel),
	);

	router.post(
		"/login",
		authIpRateLimiter,
		authRateLimiter,
		ZodValidatorMiddleware(loginDeleteRecoverAccSchema),
		(req, res, next) =>
			authControllers.loginController(req, res, next, userModel, sessionModel),
	);

	router.post("/logout", refreshTokenHandler, (req, res, next) =>
		authControllers.logoutController(req, res, next, userModel, sessionModel),
	);

	router.post("/token/refresh", refreshTokenHandler, (req, res, next) =>
		authControllers.tokenRotationController(
			req,
			res,
			next,
			userModel,
			sessionModel,
		),
	);

	// ── OTP ────────────────────────────────────────────────────────────────────

	router.post(
		"/otp/verify",
		otpVerificationLimiter,
		ZodValidatorMiddleware(otpSchema),
		(req, res, next) =>
			authControllers.verificationController(
				req,
				res,
				next,
				userModel,
				sessionModel,
			),
	);

	router.post(
		"/otp/resend",
		otpGenerationLimiter,
		ZodValidatorMiddleware(otpResendSchema),
		(req, res, next) =>
			authControllers.resendOtpController(req, res, next, userModel),
	);

	// ── Password ───────────────────────────────────────────────────────────────

	router.post(
		"/password/forgot",
		authIpRateLimiter,
		authRateLimiter,
		ZodValidatorMiddleware(emailSchema),
		(req, res, next) =>
			authControllers.forgotPasswordEmailController(req, res, next, userModel),
	);

	router.post(
		"/password/forgot/reset",
		authIpRateLimiter,
		authRateLimiter,
		ZodValidatorMiddleware(forgotPasswordResetSchema),
		(req, res, next) =>
			authControllers.forgotPasswordResetController(
				req,
				res,
				next,
				userModel,
				sessionModel,
			),
	);

	// NOTE: /password/forgot/login has been removed (AUTH-C1).
	// After resetting the password, users log in via the normal /login endpoint.

	// ── Account ────────────────────────────────────────────────────────────────

	router.get("/account", accessTokenHandler, (req, res, next) =>
		authControllers.getUserAccountController(req, res, next, userModel),
	);

	router.patch(
		"/account",
		accessTokenHandler,
		ZodValidatorMiddleware(updateDetailsSchema),
		(req, res, next) =>
			authControllers.updateDetailsController(req, res, next, userModel),
	);

	router.delete(
		"/account",
		strictAuthHandler,
		ZodValidatorMiddleware(loginDeleteRecoverAccSchema),
		(req, res, next) =>
			authControllers.deleteAccountController(req, res, next, userModel),
	);

	router.patch(
		"/account/recover",
		strictAuthHandler,
		ZodValidatorMiddleware(loginDeleteRecoverAccSchema),
		(req, res, next) =>
			authControllers.recoverDeletedAccountController(
				req,
				res,
				next,
				userModel,
				sessionModel,
			),
	);

	router.patch(
		"/account/profile",
		accessTokenHandler,
		fileUploadMiddleware,
		profileUpdateLimiter,
		ZodValidatorMiddleware(profileUpdateSchema),
		(req, res, next) =>
			authControllers.updateProfile(req, res, next, userModel),
	);

	router.post(
		"/account/2fa/enable",
		accessTokenHandler,
		(req: any, res, next) =>
			authControllers.enable2FAController(req, res, next, userModel),
	);
	router.post(
		"/account/2fa/confirm",
		accessTokenHandler,
		ZodValidatorMiddleware(totpSchema),
		(req: any, res, next) =>
			authControllers.confirm2FAController(req, res, next, userModel),
	);

	router.post(
		"/account/2fa/verify",
		twoFAVerifyLimiter,
		ZodValidatorMiddleware(twoFALoginVerifySchema),
		(req: any, res, next) =>
			authControllers.verify2FAController(
				req,
				res,
				next,
				userModel,
				sessionModel,
			),
	);
	router.post(
		"/account/2fa/disable",
		accessTokenHandler,
		twoFAVerifyLimiter,
		ZodValidatorMiddleware(disable2FASchema),
		(req: any, res, next) =>
			authControllers.disable2FAController(req, res, next, userModel),
	);
	router.post(
		"/account/2fa/backup-codes/regenerate",
		accessTokenHandler,
		twoFAVerifyLimiter,
		ZodValidatorMiddleware(regenerateBackupCodesSchema),
		(req, res, next) =>
			authControllers.regenerate2FABackupCodesController(
				req,
				res,
				next,
				userModel,
			),
	);

	router.post(
		"/account/phone",
		accessTokenHandler,
		ZodValidatorMiddleware(phoneNumberSchema),
		(req, res, next) =>
			authControllers.setPhoneNumberController(req, res, next),
	);

	router.post(
		"/account/phone/verify",
		accessTokenHandler,
		ZodValidatorMiddleware(phoneVerificationSchema),
		(req, res, next) =>
			authControllers.verifyPhoneController(req, res, next, userModel),
	);

	return router;
}
