import type mongoose from "mongoose";

export type ClientSession = {
	clientId: string;
	userId: mongoose.Types.ObjectId;
	familyId: string;
	refreshHash: string;
	usedRefreshHashes: string[];
	userAgent: string;
	ip: string;
	expiresAt: Date;
	createdAt: Date;
	updatedAt: Date;
};

export type ClientSessionDocument = mongoose.HydratedDocument<ClientSession>;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ClientSessionStaticMethods extends mongoose.Model<ClientSession> {}
