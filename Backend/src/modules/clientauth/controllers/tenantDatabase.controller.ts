import type { NextFunction, Request, Response } from "express";
import type { SubscriptionStaticMethods } from "../../../types/mongoModels/subscription.type.js";
import type { UserStaticMethods } from "../../../types/mongoModels/user.type.js";
import { encryptSecret } from "../../auth/utils/authcontroller.utils.js";
import { standardResponse } from "../../../utils/apiResponse.utils.js";
import { logger } from "../../../utils/logger.utils.js";
import type { TenantPostgresPoolCache } from "../stores/postgresTenantStore.js";
import { testTenantPostgresConnection } from "../stores/postgresTenantStore.js";
import { tenantPostgresConnectionSchema } from "../../../libs/zod/clientAdmin.zodschema.js";
import { resolveClientId } from "../utils/clientAdminController.utils.js";

type RequestWithApiOwner = Request & { apiOwnerId?: string };

export async function saveTenantPostgresConnection(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
	subscriptionModel: SubscriptionStaticMethods,
	poolCache: TenantPostgresPoolCache,
) {
	try {
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		const parsed = tenantPostgresConnectionSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json(
				standardResponse(
					false,
					"Invalid PostgreSQL connection settings",
					parsed.error.issues,
				),
			);
		}

		const subscription = await subscriptionModel
			.findOne({
				userId: clientId,
				subscriptionType: "Pro",
				subscriptionStatus: "Active",
				subscriptionEndDate: { $gt: new Date() },
			})
			.exec();
		if (!subscription) {
			return res
				.status(403)
				.json(standardResponse(false, "An active Pro subscription is required"));
		}

		try {
			await testTenantPostgresConnection(parsed.data.connectionString);
		} catch (error) {
			const errorCode =
				typeof error === "object" &&
				error !== null &&
				"code" in error &&
				typeof error.code === "string"
					? error.code
					: "connection_failed";
			logger.warn("tenant_postgres_connection_test_failed", {
				clientId,
				errorCode,
			});
			return res.status(400).json(
				standardResponse(
					false,
					"Could not connect to the provided PostgreSQL database",
				),
			);
		}

		const owner = await userModel.findByIdAndUpdate(
			clientId,
			{
				$set: {
					tenantPostgresUriEncrypted: encryptSecret(
						parsed.data.connectionString,
					),
				},
			},
			{ new: false },
		);
		if (!owner) {
			return res.status(404).json(standardResponse(false, "Account not found"));
		}
		await poolCache.remove(clientId);

		return res.status(200).json(
			standardResponse(
				true,
				"PostgreSQL connection tested and saved successfully",
			),
		);
	} catch (error) {
		next(error);
	}
}

export async function removeTenantPostgresConnection(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
	poolCache: TenantPostgresPoolCache,
) {
	try {
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		const owner = await userModel.findByIdAndUpdate(
			clientId,
			{ $unset: { tenantPostgresUriEncrypted: "" } },
			{ new: false },
		);
		if (!owner) {
			return res.status(404).json(standardResponse(false, "Account not found"));
		}
		await poolCache.remove(clientId);
		return res.status(200).json(
			standardResponse(
				true,
				"PostgreSQL connection removed; the tenant will use MongoDB storage",
			),
		);
	} catch (error) {
		next(error);
	}
}
