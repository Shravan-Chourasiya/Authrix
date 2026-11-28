import mongoose from "mongoose";
import type {
	ClientSession,
	ClientSessionStaticMethods,
} from "../types/clientSession.type.js";

const clientSessionSchema = new mongoose.Schema<ClientSession>(
	{
		clientId: { type: String, required: true },
		userId: {
			type: mongoose.Schema.Types.ObjectId,
			ref: "ClientUser",
			required: true,
		},
		familyId: { type: String, required: true },
		refreshHash: { type: String, required: true, select: false },
		usedRefreshHashes: { type: [String], default: [], select: false },
		userAgent: { type: String, required: true, maxlength: 512 },
		ip: { type: String, required: true, maxlength: 64 },
		expiresAt: { type: Date, required: true },
	},
	{
		timestamps: true,
		collection: "client_sessions",
	},
);

clientSessionSchema.index({ clientId: 1, familyId: 1 }, { unique: true });
clientSessionSchema.index({ clientId: 1, userId: 1 });
clientSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export function initClientSessionModel(db: mongoose.Connection) {
	return db.model<ClientSession, ClientSessionStaticMethods>(
		"ClientSession",
		clientSessionSchema,
	);
}
