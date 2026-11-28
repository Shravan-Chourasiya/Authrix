import express from "express";
import * as clientUserControllers from "../modules/clientauth/controllers/clientUser.controller.js";
import * as clientSessionControllers from "../modules/clientauth/controllers/clientSession.controller.js";
import { apikeyHandlerFunction } from "../middlewares/apikeyhandler.middleware.js";
import { resolveIP } from "../middlewares/ipResolver.middleware.js";
import { resolveScopes } from "../middlewares/scopeResolver.middleware.js";
import { ZodValidatorMiddleware } from "../middlewares/zodvalidation.middleware.js";
import { createPurposeValidatorMiddleware } from "../middlewares/purposevalidator.middleware.js";
import { createMiddlewareWrapper } from "../utils/middlewareWrapper.js";
import { asyncErrorHandler } from "../utils/asynchandler.utils.js";
import {
	clientApiRateLimiter,
	clientAuthRateLimiter,
	clientOtpGenerationLimiter,
	clientOtpVerificationLimiter,
	clientProfileUpdateLimiter,
} from "../modules/clientauth/utils/rateLimiters.js";
import {
	RegisterSchema,
	LoginSchema,
	ResendOTPSchema,
	ForgotPasswordSchema,
	UpdatePasswordSchema,
	UpdateUsernameSchema,
	UpdateEmailSchema,
	DeleteAccountSchema,
	RecoverAccountSchema,
	VerifyEmailOnRegisterSchema,
	VerifyCurrentEmailSchema,
	VerifyNewEmailSchema,
	VerifyForgotPasswordSchema,
	VerifyUpdatePasswordSchema,
	VerifyAccountRecoverySchema,
	ClientRefreshSchema,
	ClientVerifyAccessTokenSchema,
	LogoutSchema,
} from "../modules/clientauth/utils/zodSchemas.js";
import type { TenantStoreResolver } from "../modules/clientauth/types/tenantStore.type.js";
import { withTenantStore } from "../modules/clientauth/utils/tenantStoreRoute.utils.js";
import type { ClientSessionStaticMethods } from "../modules/clientauth/types/clientSession.type.js";
import type { ApiKeyStaticMethods } from "../types/mongoModels/apikeys.type.js";
import { CLIENT_OTP_PURPOSES } from "../constants.js";
import {
	createClientAccessTokenMiddleware,
	createOtpPurposeAccessTokenMiddleware,
} from "../modules/clientauth/middlewares/clientAccessToken.middleware.js";

const VALID_PURPOSES = Object.values(CLIENT_OTP_PURPOSES) as string[];

const verifyPurposeSchemaMap: Record<
	string,
	Parameters<typeof ZodValidatorMiddleware>[0]
> = {
	[CLIENT_OTP_PURPOSES.VERIFY_EMAIL_REGISTER]: VerifyEmailOnRegisterSchema,
	[CLIENT_OTP_PURPOSES.VERIFY_CURRENT_EMAIL]: VerifyCurrentEmailSchema,
	[CLIENT_OTP_PURPOSES.VERIFY_NEW_EMAIL]: VerifyNewEmailSchema,
	[CLIENT_OTP_PURPOSES.FORGOT_PASSWORD]: VerifyForgotPasswordSchema,
	[CLIENT_OTP_PURPOSES.UPDATE_PASSWORD]: VerifyUpdatePasswordSchema,
	[CLIENT_OTP_PURPOSES.ACCOUNT_RECOVERY]: VerifyAccountRecoverySchema,
};

export function createClientUserRouter({
	tenantStoreResolver,
	apiKeyModel,
	clientSessionModel,
}: {
	tenantStoreResolver: TenantStoreResolver;
	apiKeyModel: ApiKeyStaticMethods;
	clientSessionModel: ClientSessionStaticMethods;
}): express.Router {
	const apikeyHandler = createMiddlewareWrapper(
		apiKeyModel,
		apikeyHandlerFunction,
		asyncErrorHandler,
	);
	const ipResolver = createMiddlewareWrapper(
		apiKeyModel,
		resolveIP,
		asyncErrorHandler,
	);
	const scopeResolver = createMiddlewareWrapper(
		apiKeyModel,
		resolveScopes,
		asyncErrorHandler,
	);
	const requireClientAccessToken =
		createClientAccessTokenMiddleware(clientSessionModel);
	const requireClientAccessTokenForOtp =
		createOtpPurposeAccessTokenMiddleware(clientSessionModel);

	const router = express.Router();
	router.use(apikeyHandler, ipResolver, scopeResolver, clientApiRateLimiter);

	router.post(
		"/register",
		clientAuthRateLimiter,
		ZodValidatorMiddleware(RegisterSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientUserControllers.registerController(req, res, next, store),
		),
	);

	router.post(
		"/login",
		clientAuthRateLimiter,
		ZodValidatorMiddleware(LoginSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientUserControllers.loginController(
				req,
				res,
				next,
				store,
				clientSessionModel,
			),
		),
	);

	router.post(
		"/token/refresh",
		clientAuthRateLimiter,
		ZodValidatorMiddleware(ClientRefreshSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientSessionControllers.refreshClientSessionController(
				req,
				res,
				next,
				store,
				clientSessionModel,
			),
		),
	);

	router.post(
		"/token/verify",
		ZodValidatorMiddleware(ClientVerifyAccessTokenSchema),
		(req, res, next) =>
			clientSessionControllers.verifyClientAccessTokenController(
				req,
				res,
				next,
				clientSessionModel,
			),
	);

	router.post(
		"/logout",
		requireClientAccessToken,
		ZodValidatorMiddleware(LogoutSchema),
		(req, res, next) =>
			clientSessionControllers.logoutClientSessionController(
				req,
				res,
				next,
				clientSessionModel,
			),
	);

	router.post(
		"/otp/verify",
		clientOtpVerificationLimiter,
		createPurposeValidatorMiddleware(verifyPurposeSchemaMap, VALID_PURPOSES),
		requireClientAccessTokenForOtp,
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientUserControllers.verifyOTPController(
				req,
				res,
				next,
				store,
				clientSessionModel,
			),
		),
	);

	router.post(
		"/otp/resend",
		clientOtpGenerationLimiter,
		requireClientAccessTokenForOtp,
		ZodValidatorMiddleware(ResendOTPSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientUserControllers.resendOTPController(req, res, next, store),
		),
	);

	router.post(
		"/password/forgot",
		clientAuthRateLimiter,
		ZodValidatorMiddleware(ForgotPasswordSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientUserControllers.initiateForgotPasswordController(
				req,
				res,
				next,
				store,
			),
		),
	);

	router.post(
		"/account/password",
		requireClientAccessToken,
		ZodValidatorMiddleware(UpdatePasswordSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientUserControllers.initiateUpdatePasswordController(
				req,
				res,
				next,
				store,
			),
		),
	);

	router.patch(
		"/account/username",
		requireClientAccessToken,
		clientProfileUpdateLimiter,
		ZodValidatorMiddleware(UpdateUsernameSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientUserControllers.updateUsernameController(
				req,
				res,
				next,
				store,
			),
		),
	);

	router.post(
		"/account/email",
		requireClientAccessToken,
		clientProfileUpdateLimiter,
		ZodValidatorMiddleware(UpdateEmailSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientUserControllers.initiateEmailUpdateController(
				req,
				res,
				next,
				store,
			),
		),
	);

	router.delete(
		"/account",
		requireClientAccessToken,
		ZodValidatorMiddleware(DeleteAccountSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientUserControllers.deleteAccountController(
				req,
				res,
				next,
				store,
				clientSessionModel,
			),
		),
	);

	router.post(
		"/account/recover",
		clientAuthRateLimiter,
		ZodValidatorMiddleware(RecoverAccountSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientUserControllers.recoverAccountController(req, res, next, store),
		),
	);

	return router;
}
