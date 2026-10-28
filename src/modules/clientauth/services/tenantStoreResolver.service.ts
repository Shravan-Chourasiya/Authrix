import type { SubscriptionStaticMethods } from "../../../types/mongoModels/subscription.type.js";
import type { UserStaticMethods } from "../../../types/mongoModels/user.type.js";
import type { ClientUserStaticMethods } from "../types/userMongo.type.js";
import type { TenantStoreResolver } from "../types/tenantStore.type.js";
import { decryptSecret } from "../../auth/utils/authcontroller.utils.js";
import { DedicatedMongoStore, SharedMongoStore } from "../stores/mongoTenantStore.js";
import { TenantPostgresPoolCache } from "../stores/postgresTenantStore.js";

export function createTenantStoreResolver(dependencies: {
	clientUserModel: ClientUserStaticMethods;
	userModel: UserStaticMethods;
	subscriptionModel: SubscriptionStaticMethods;
	dedicatedMongoStore: DedicatedMongoStore;
	postgresPoolCache: TenantPostgresPoolCache;
}): TenantStoreResolver {
	const sharedMongoStore = new SharedMongoStore(dependencies.clientUserModel);

	return async (clientId) => {
		const subscription = await dependencies.subscriptionModel
			.findOne({
				userId: clientId,
				subscriptionStatus: "Active",
				subscriptionEndDate: { $gt: new Date() },
			})
			.sort({ updatedAt: -1 })
			.exec();
		const plan = subscription?.subscriptionType ?? "Free";

		if (plan === "Free") return sharedMongoStore;
		if (plan === "Basic") return dependencies.dedicatedMongoStore;

		const owner = await dependencies.userModel
			.findById(clientId)
			.select("+tenantPostgresUriEncrypted")
			.exec();
		const encryptedUri = owner?.tenantPostgresUriEncrypted;
		if (!encryptedUri) return dependencies.dedicatedMongoStore;
		if (!encryptedUri.includes(":")) {
			throw new Error("Stored tenant PostgreSQL URL is not encrypted");
		}

		const connectionString = decryptSecret(encryptedUri);
		return dependencies.postgresPoolCache.getStore(clientId, connectionString);
	};
}
