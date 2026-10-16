import mongoose from "mongoose";
import type {
	ApiKeyDocument,
	ApiKeyStaticMethods,
} from "../../../types/mongoModels/apikeys.type.js";

const apiKeySchema = new mongoose.Schema(
	{
		userId: {
			type: mongoose.Schema.Types.ObjectId,
			ref: "Users",
			required: true,
			index: true,
		},

		name: {
			type: String,
			required: true,
			trim: true,
			maxlength: 100,
		},

		description: {
			type: String,
			trim: true,
			maxlength: 500,
		},

		// v2: unique public identifier used for DB lookup (replaces keyPrefix collision)
		publicId: {
			type: String,
			unique: true,
			sparse: true, // allows null on legacy docs
		},

		// v2: HMAC-SHA256(secret, API_KEY_PEPPER) stored as hex. Never bcrypt.
		secretHash: {
			type: String,
			select: false,
		},

		// 1 = legacy bcrypt (rejected at auth time), 2 = HMAC-SHA256
		keyVersion: {
			type: Number,
			default: 1,
		},

		// Legacy field — kept so old documents don't break reads
		keyHash: {
			type: String,
			select: false,
		},

		keyPrefix: {
			type: String,
			index: true,
		},

		keyHint: {
			type: String,
			required: true,
		},

		subscriptionType: {
			type: String,
			enum: ["Free", "Basic", "Pro"],
			required: true,
			index: true,
		},

		scopes: {
			type: [String],
			default: ["read"],
			enum: ["read", "write", "delete", "admin"],
		},

		keyStatus: {
			type: String,
			enum: ["active", "revoked", "expired", "blacklisted"],
			default: "active",
			index: true,
		},

		isRevoked: {
			type: Boolean,
			default: false,
			index: true,
		},

		revokedAt: Date,
		revokedReason: String,

		isBlacklisted: {
			type: Boolean,
			default: false,
			index: true,
		},

		blacklistedAt: Date,
		blacklistedReason: String,

		expiresAt: { type: Date },
		lastUsedAt: { type: Date },

		usageCount: {
			type: Number,
			default: 0,
		},

		rateLimit: {
			requestsPerMinute: { type: Number, default: 60 },
			requestsPerHour: { type: Number, default: 1000 },
		},

		allowedIPs: { type: [String], default: [] },

		environment: {
			type: String,
			enum: ["production", "development", "test"],
			default: "production",
		},
	},
	{
		timestamps: true,
		collection: "apikeys",
	},
);

// ============ INDEXES ============
apiKeySchema.index({ userId: 1, keyStatus: 1 });
apiKeySchema.index({ userId: 1, isRevoked: 1, isBlacklisted: 1 });
apiKeySchema.index({ subscriptionType: 1, keyStatus: 1 });
apiKeySchema.index({ lastUsedAt: 1 });
apiKeySchema.index(
	{ expiresAt: 1 },
	{ expireAfterSeconds: 0, partialFilterExpression: { keyStatus: "expired" } },
);

// ============ VIRTUAL FIELDS ============
apiKeySchema.virtual("isExpired").get(function () {
	return this.expiresAt ? new Date() > this.expiresAt : false;
});
apiKeySchema.virtual("isActive").get(function () {
	return this.keyStatus === "active" && !this.isRevoked && !this.isBlacklisted;
});
apiKeySchema.virtual("daysUntilExpiry").get(function () {
	if (!this.expiresAt) return null;
	const diff = this.expiresAt.getTime() - Date.now();
	return Math.ceil(diff / (1000 * 60 * 60 * 24));
});

// ============ MIDDLEWARE ============
// Status sync only — bcrypt hashing removed (KEY-L1, KEY-H1)
apiKeySchema.pre("save", function () {
	if (this.isModified("isRevoked") && this.isRevoked) {
		this.keyStatus = "revoked";
		if (!this.revokedAt) this.revokedAt = new Date();
	}
	if (this.isModified("isBlacklisted") && this.isBlacklisted) {
		this.keyStatus = "blacklisted";
		if (!this.blacklistedAt) this.blacklistedAt = new Date();
	}
	if (this.expiresAt && new Date() > this.expiresAt) {
		this.keyStatus = "expired";
	}
});

// ============ INSTANCE METHODS ============
apiKeySchema.methods.revoke = async function (reason?: string): Promise<void> {
	this.isRevoked = true;
	this.keyStatus = "revoked";
	this.revokedAt = new Date();
	if (reason) this.revokedReason = reason;
	await this.save();
};

apiKeySchema.methods.blacklist = async function (reason?: string): Promise<void> {
	this.isBlacklisted = true;
	this.keyStatus = "blacklisted";
	this.blacklistedAt = new Date();
	if (reason) this.blacklistedReason = reason;
	await this.save();
};

apiKeySchema.methods.updateUsage = async function (): Promise<void> {
	this.lastUsedAt = new Date();
	this.usageCount += 1;
	await this.save();
};

// v2 keys are verified in the middleware via HMAC; this method is legacy-only
apiKeySchema.methods.verifyKey = function (_plainKey: string): boolean {
	return false;
};

apiKeySchema.methods.hasScope = function (httpMethod: string): boolean {
	const mappedScopes: Record<string, string[]> = {
		READ:   ["GET", "HEAD", "OPTIONS"],
		WRITE:  ["POST", "PUT", "PATCH"],
		DELETE: ["DELETE"],
		ADMIN:  ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"],
	};
	const method = httpMethod.toUpperCase();
	for (const scope of this.scopes) {
		const allowed = mappedScopes[scope.toUpperCase()];
		if (allowed?.includes(method)) return true;
	}
	return false;
};

apiKeySchema.methods.isIPAllowed = function (ip: string): boolean {
	if (this.allowedIPs.length === 0) return true;
	if (
		this.allowedIPs.length === 1 &&
		["0.0.0.0", "00.00.00.00", "000.000.000.000"].includes(this.allowedIPs[0] ?? "")
	) return true;
	return this.allowedIPs.includes(ip);
};

// ============ STATIC METHODS ============
apiKeySchema.statics.findActiveKeys = function (userId: string) {
	return this.find({ userId, keyStatus: "active", isRevoked: false, isBlacklisted: false });
};

apiKeySchema.statics.revokeAllUserKeys = async function (userId: string, reason?: string): Promise<void> {
	await this.updateMany(
		{ userId, isRevoked: false },
		{ isRevoked: true, keyStatus: "revoked", revokedAt: new Date(), revokedReason: reason },
	);
};

apiKeySchema.set("toJSON", { virtuals: true });
apiKeySchema.set("toObject", { virtuals: true });

export function initApiKeyModel(TaskapiDb: mongoose.Connection) {
	return TaskapiDb.model<ApiKeyDocument, ApiKeyStaticMethods>("ApiKey", apiKeySchema);
}
