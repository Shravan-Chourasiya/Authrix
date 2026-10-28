import type { ClientUser } from "./userMongo.type.js";

export type TenantUserRecord = ClientUser & {
	_id: string;
};

export type NewTenantUser = Partial<Omit<ClientUser, "clientId">> &
	Pick<ClientUser, "email">;

export type TenantUserLookupOptions = {
	includeSecrets?: boolean;
};

export type TenantUserMutation = {
	set?: Record<string, unknown>;
	unset?: string[];
	increment?: Partial<Record<"failedLoginAttempts", number>>;
};

export type TenantUserMatch = Partial<
	Pick<ClientUser, "emailVerified" | "isDeleted" | "status">
> & {
	passwordHash?: string | null;
};

export type TenantUserPage = {
	items: TenantUserRecord[];
	nextCursor: string | null;
};

export interface TenantStore {
	createUser(clientId: string, user: NewTenantUser): Promise<TenantUserRecord>;
	findByEmail(
		clientId: string,
		email: string,
		options?: TenantUserLookupOptions,
	): Promise<TenantUserRecord | null>;
	findById(
		clientId: string,
		userId: string,
		options?: TenantUserLookupOptions,
	): Promise<TenantUserRecord | null>;
	updateUser(
		clientId: string,
		userId: string,
		mutation: TenantUserMutation,
		options?: TenantUserLookupOptions & { match?: TenantUserMatch },
	): Promise<TenantUserRecord | null>;
	listUsers(input: {
		clientId: string;
		limit: number;
		cursor?: string;
		status?: ClientUser["status"];
	}): Promise<TenantUserPage>;
	deleteUser(clientId: string, userId: string): Promise<boolean>;
	countUsers(clientId: string): Promise<number>;
	emailExists(clientId: string, email: string): Promise<boolean>;
}

export type TenantStoreResolver = (clientId: string) => Promise<TenantStore>;
