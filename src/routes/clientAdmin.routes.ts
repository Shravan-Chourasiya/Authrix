import express from "express";
import { ClientUserStaticMethods } from "../modules/clientauth/types/userMongo.type.js";
import { ApiKeyStaticMethods } from "../types/mongoModels/apikeys.type.js";
import { SessionStaticMethods } from "../types/mongoModels/session.type.js";
import * as clientAdminControllers from "../modules/clientauth/controllers/clientAdmin.controller.js";
import { apikeyHandlerFunction } from "../middlewares/apikeyhandler.middleware.js";
import { sessionGuardHandlerFunction } from "../middlewares/tokenhandler.middleware.js";
import { resolveIP } from "../middlewares/ipResolver.middleware.js";
import { resolveScopes } from "../middlewares/scopeResolver.middleware.js";
import { createMiddlewareWrapper } from "../utils/middlewareWrapper.js";
import { asyncErrorHandler } from "../utils/asynchandler.utils.js";
import { clientApiRateLimiter } from "../modules/clientauth/utils/rateLimiters.js";
import { apikeyUsageLimiter } from "../middlewares/ratelimiting.middleware.js";
import { ZodValidatorMiddleware } from "../middlewares/zodvalidation.middleware.js";
import {
	adminAddNewUserSchema,
	adminModifyUserSchema,
	adminSetUserPasswordSchema,
	adminUserStatusSchema,
} from "../libs/zod/clientAdmin.zodschema.js";
import { requireApiOwnerSession } from "../middlewares/requireApiOwnerSession.middleware.js";
import type { ClientSessionStaticMethods } from "../modules/clientauth/types/clientSession.type.js";

export function createClientAdminRouter({
	clientUserModel,
	apiKeyModel,
	sessionModel,
	clientSessionModel,
}: {
	clientUserModel: ClientUserStaticMethods;
	apiKeyModel: ApiKeyStaticMethods;
	sessionModel: SessionStaticMethods;
	clientSessionModel: ClientSessionStaticMethods;
}): express.Router {
	const router = express.Router();

	const apikeyHandler = createMiddlewareWrapper(
		apiKeyModel,
		apikeyHandlerFunction,
		asyncErrorHandler,
	);

	const sessionGuard = createMiddlewareWrapper(
		sessionModel,
		sessionGuardHandlerFunction,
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

	router.use(
		apikeyHandler,
		ipResolver,
		scopeResolver,
		clientApiRateLimiter,
		apikeyUsageLimiter,
		sessionGuard,
		requireApiOwnerSession,
	);

	router.get("/users", (req, res, next) =>
		clientAdminControllers.getAllUsersList(req, res, next, clientUserModel),
	);

	// filter via ?status=active  (was /:f)
	router.get("/users/filter", (req, res, next) =>
		clientAdminControllers.getFilteredUsersList(req, res, next, clientUserModel),
	);

	router.post(
		"/users",
		ZodValidatorMiddleware(adminAddNewUserSchema),
		(req, res, next) =>
			clientAdminControllers.addUser(req, res, next, clientUserModel),
	);

	router.patch(
		"/users/:userId/password",
		ZodValidatorMiddleware(adminSetUserPasswordSchema),
		(req, res, next) =>
			clientAdminControllers.setUserPassword(
				req,
				res,
				next,
				clientUserModel,
				clientSessionModel,
			),
	);

	router.patch(
		"/users/:userId",
		ZodValidatorMiddleware(adminModifyUserSchema),
		(req, res, next) =>
			clientAdminControllers.modifyUser(
				req,
				res,
				next,
				clientUserModel,
				clientSessionModel,
			),
	);

	// DELETE on resource directly — no /delete suffix
	router.delete("/users/:userId", (req, res, next) =>
		clientAdminControllers.deleteUser(
			req,
			res,
			next,
			clientUserModel,
			clientSessionModel,
		),
	);

	// unified status endpoint — action passed in body: { action: "blacklist" | "unblacklist" }
	router.patch(
		"/users/:userId/status",
		ZodValidatorMiddleware(adminUserStatusSchema),
		(req, res, next) => {
			const { action } = req.body as { action?: string };
			if (action === "unblacklist") {
				return clientAdminControllers.unBlackListUser(
					req,
					res,
					next,
					clientUserModel,
					clientSessionModel,
				);
			}
			return clientAdminControllers.blackListOrBlockUser(
				req,
				res,
				next,
				clientUserModel,
				clientSessionModel,
			);
		},
	);

	return router;
}
