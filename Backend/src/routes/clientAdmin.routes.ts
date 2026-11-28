import express from "express";
import type { TenantStoreResolver } from "../modules/clientauth/types/tenantStore.type.js";
import { ApiKeyStaticMethods } from "../types/mongoModels/apikeys.type.js";
import { SessionStaticMethods } from "../types/mongoModels/session.type.js";
import type { UserStaticMethods } from "../types/mongoModels/user.type.js";
import type { SubscriptionStaticMethods } from "../types/mongoModels/subscription.type.js";
import * as clientAdminControllers from "../modules/clientauth/controllers/clientAdmin.controller.js";
import * as tenantDatabaseControllers from "../modules/clientauth/controllers/tenantDatabase.controller.js";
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
import { withTenantStore } from "../modules/clientauth/utils/tenantStoreRoute.utils.js";
import type { TenantPostgresPoolCache } from "../modules/clientauth/stores/postgresTenantStore.js";
import { tenantPostgresConnectionSchema } from "../libs/zod/clientAdmin.zodschema.js";

export function createClientAdminRouter({
	tenantStoreResolver,
	apiKeyModel,
	sessionModel,
	clientSessionModel,
	userModel,
	subscriptionModel,
	poolCache,
}: {
	tenantStoreResolver: TenantStoreResolver;
	apiKeyModel: ApiKeyStaticMethods;
	sessionModel: SessionStaticMethods;
	clientSessionModel: ClientSessionStaticMethods;
	userModel: UserStaticMethods;
	subscriptionModel: SubscriptionStaticMethods;
	poolCache: TenantPostgresPoolCache;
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

	router.get(
		"/users",
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientAdminControllers.getAllUsersList(req, res, next, store),
		),
	);

	// filter via ?status=active  (was /:f)
	router.get(
		"/users/filter",
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientAdminControllers.getFilteredUsersList(req, res, next, store),
		),
	);

	router.post(
		"/users",
		ZodValidatorMiddleware(adminAddNewUserSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientAdminControllers.addUser(req, res, next, store),
		),
	);

	router.patch(
		"/users/:userId/password",
		ZodValidatorMiddleware(adminSetUserPasswordSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientAdminControllers.setUserPassword(
				req,
				res,
				next,
				store,
				clientSessionModel,
			),
		),
	);

	router.patch(
		"/users/:userId",
		ZodValidatorMiddleware(adminModifyUserSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientAdminControllers.modifyUser(
				req,
				res,
				next,
				store,
				clientSessionModel,
			),
		),
	);

	// DELETE on resource directly — no /delete suffix
	router.delete(
		"/users/:userId",
		withTenantStore(tenantStoreResolver, (req, res, next, store) =>
			clientAdminControllers.deleteUser(
				req,
				res,
				next,
				store,
				clientSessionModel,
			),
		),
	);

	// unified status endpoint — action passed in body: { action: "blacklist" | "unblacklist" }
	router.patch(
		"/users/:userId/status",
		ZodValidatorMiddleware(adminUserStatusSchema),
		withTenantStore(tenantStoreResolver, (req, res, next, store) => {
			const { action } = req.body as { action?: string };
			if (action === "unblacklist") {
				return clientAdminControllers.unBlackListUser(
					req,
					res,
					next,
					store,
					clientSessionModel,
				);
			}
			return clientAdminControllers.blackListOrBlockUser(
				req,
				res,
				next,
				store,
				clientSessionModel,
			);
		}),
	);

	router.post(
		"/database/postgres",
		ZodValidatorMiddleware(tenantPostgresConnectionSchema),
		(req, res, next) =>
			tenantDatabaseControllers.saveTenantPostgresConnection(
				req,
				res,
				next,
				userModel,
				subscriptionModel,
				poolCache,
			),
	);

	router.delete("/database/postgres", (req, res, next) =>
		tenantDatabaseControllers.removeTenantPostgresConnection(
			req,
			res,
			next,
			userModel,
			poolCache,
		),
	);

	return router;
}
