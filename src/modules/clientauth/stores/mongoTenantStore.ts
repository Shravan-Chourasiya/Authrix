import mongoose, { type Connection } from "mongoose";
import { initClientUserModel } from "../schemas/userMongo.schema.js";
import type {
	ClientUser,
	ClientUserDocument,
	ClientUserStaticMethods,
} from "../types/userMongo.type.js";
import type {
	NewTenantUser,
	TenantStore,
	TenantUserLookupOptions,
	TenantUserMatch,
	TenantUserMutation,
	TenantUserPage,
	TenantUserRecord,
} from "../types/tenantStore.type.js";

type ModelForTenant = (clientId: string) => ClientUserStaticMethods;

function toTenantUser(
	user: ClientUserDocument,
	options?: TenantUserLookupOptions,
): TenantUserRecord {
	const {
		passwordHash,
		lastPassword,
		twoFactorSecret,
		...safeUser
	} = user.toObject();
	return {
		...safeUser,
		_id: user._id.toString(),
		...(options?.includeSecrets && passwordHash !== undefined
			? { passwordHash }
			: {}),
		...(options?.includeSecrets && lastPassword !== undefined
			? { lastPassword }
			: {}),
		...(options?.includeSecrets && twoFactorSecret !== undefined
			? { twoFactorSecret }
			: {}),
	} as TenantUserRecord;
}

function buildUpdate(mutation: TenantUserMutation) {
	const update: Record<string, unknown> = {};
	if (mutation.set && Object.keys(mutation.set).length > 0) {
		update.$set = mutation.set;
	}
	if (mutation.unset && mutation.unset.length > 0) {
		update.$unset = Object.fromEntries(
			mutation.unset.map((field) => [field, ""]),
		);
	}
	if (
		mutation.increment &&
		Object.keys(mutation.increment).length > 0
	) {
		update.$inc = mutation.increment;
	}
	return update;
}

class MongoTenantStore implements TenantStore {
	constructor(private readonly modelForTenant: ModelForTenant) {}

	async createUser(
		clientId: string,
		user: NewTenantUser,
	): Promise<TenantUserRecord> {
		const created = await this.modelForTenant(clientId).create({
			...user,
			clientId,
		});
		return toTenantUser(created);
	}

	async findByEmail(
		clientId: string,
		email: string,
		options?: TenantUserLookupOptions,
	): Promise<TenantUserRecord | null> {
		const query = this.modelForTenant(clientId).findOne({
			clientId,
			email: email.toLowerCase().trim(),
		});
		if (options?.includeSecrets) {
			query.select("+passwordHash +lastPassword +twoFactorSecret");
		}
		const user = await query.exec();
		return user ? toTenantUser(user, options) : null;
	}

	async findById(
		clientId: string,
		userId: string,
		options?: TenantUserLookupOptions,
	): Promise<TenantUserRecord | null> {
		const query = this.modelForTenant(clientId).findOne({
			clientId,
			_id: userId,
		});
		if (options?.includeSecrets) {
			query.select("+passwordHash +lastPassword +twoFactorSecret");
		}
		const user = await query.exec();
		return user ? toTenantUser(user, options) : null;
	}

	async updateUser(
		clientId: string,
		userId: string,
		mutation: TenantUserMutation,
		options?: TenantUserLookupOptions & { match?: TenantUserMatch },
	): Promise<TenantUserRecord | null> {
		const match = options?.match;
		const query = this.modelForTenant(clientId).findOneAndUpdate(
			{
				clientId,
				_id: userId,
				...(match?.status !== undefined ? { status: match.status } : {}),
				...(match?.emailVerified !== undefined
					? { emailVerified: match.emailVerified }
					: {}),
				...(match?.isDeleted !== undefined
					? { isDeleted: match.isDeleted }
					: {}),
				...(match?.passwordHash !== undefined
					? {
							passwordHash:
								match.passwordHash === null
									? { $in: [null] }
									: match.passwordHash,
						}
					: {}),
			},
			buildUpdate(mutation),
			{ new: true, runValidators: true },
		);
		if (options?.includeSecrets) {
			query.select("+passwordHash +lastPassword +twoFactorSecret");
		}
		const user = await query.exec();
		return user ? toTenantUser(user, options) : null;
	}

	async listUsers(input: {
		clientId: string;
		limit: number;
		cursor?: string;
		status?: ClientUser["status"];
	}): Promise<TenantUserPage> {
		const filter = {
			clientId: input.clientId,
			...(input.cursor
				? { _id: { $gt: new mongoose.Types.ObjectId(input.cursor) } }
				: {}),
			...(input.status ? { status: input.status } : {}),
		};
		const results = await this.modelForTenant(input.clientId)
			.find(filter)
			.select(
				"clientId email username emailVerified authProvider role status profile createdAt updatedAt",
			)
			.sort({ _id: 1 })
			.limit(input.limit + 1)
			.exec();
		const hasMore = results.length > input.limit;
		const items = (hasMore ? results.slice(0, input.limit) : results).map(
			(user) => toTenantUser(user),
		);
		const lastItem = items[items.length - 1];
		return {
			items,
			nextCursor: hasMore && lastItem ? lastItem._id : null,
		};
	}

	async deleteUser(clientId: string, userId: string): Promise<boolean> {
		const result = await this.modelForTenant(clientId).deleteOne({
			clientId,
			_id: userId,
		});
		return result.deletedCount > 0;
	}

	countUsers(clientId: string): Promise<number> {
		return this.modelForTenant(clientId).countDocuments({ clientId }).exec();
	}

	emailExists(clientId: string, email: string): Promise<boolean> {
		return this.modelForTenant(clientId).emailExists(clientId, email);
	}
}

export class SharedMongoStore extends MongoTenantStore {
	constructor(model: ClientUserStaticMethods) {
		super(() => model);
	}
}

const DEDICATED_COLLECTION_PREFIX = "authrix_client_";
const COLLECTION_NAME_PATTERN = /^[a-z0-9_]+$/;

export function getDedicatedCollectionName(clientId: string): string {
	const collectionName = `${DEDICATED_COLLECTION_PREFIX}${clientId.toLowerCase()}`;
	if (!COLLECTION_NAME_PATTERN.test(collectionName)) {
		throw new Error("Invalid tenant collection name");
	}
	return collectionName;
}

export class DedicatedMongoStore extends MongoTenantStore {
	private readonly models = new Map<string, ClientUserStaticMethods>();

	constructor(
		private readonly connection: Connection,
		private readonly maxCachedModels = 128,
	) {
		super((clientId) => this.getModel(clientId));
		if (!Number.isInteger(maxCachedModels) || maxCachedModels < 1) {
			throw new RangeError("maxCachedModels must be a positive integer");
		}
	}

	private getModel(clientId: string): ClientUserStaticMethods {
		const collectionName = getDedicatedCollectionName(clientId);
		const cached = this.models.get(collectionName);
		if (cached) {
			this.models.delete(collectionName);
			this.models.set(collectionName, cached);
			return cached;
		}

		const modelName = `TenantClientUser_${clientId.toLowerCase()}`;
		const model = initClientUserModel(
			this.connection,
			collectionName,
			modelName,
		);
		this.models.set(collectionName, model);
		if (this.models.size > this.maxCachedModels) {
			const oldest = this.models.keys().next().value;
			if (oldest) {
				const evictedModel = this.models.get(oldest);
				this.models.delete(oldest);
				if (evictedModel) {
					this.connection.deleteModel(evictedModel.modelName);
				}
			}
		}
		return model;
	}
}
