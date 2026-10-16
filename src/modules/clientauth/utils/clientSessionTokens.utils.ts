import crypto from "node:crypto";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { config } from "../../../configs/app.config.js";
import type { ClientUser } from "../types/userMongo.type.js";

export const CLIENT_ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const CLIENT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const CLIENT_TOKEN_ISSUER = "authrix-client";
export const CLIENT_TOKEN_AUDIENCE = "authrix-client-api";

export type ClientRole = ClientUser["role"];

export type ClientAccessTokenClaims = {
	sub: string;
	cid: string;
	role: ClientRole;
	sid: string;
	jti: string;
	exp: number;
};

function isClientRole(value: string): value is ClientRole {
	return value === "admin" || value === "moderator" || value === "user";
}

export function hashRefreshToken(refreshToken: string): string {
	return crypto.createHash("sha256").update(refreshToken).digest("hex");
}

export function createRefreshToken(familyId: string): string {
	return `${familyId}.${crypto.randomBytes(32).toString("base64url")}`;
}

export function parseRefreshToken(
	refreshToken: string,
): { familyId: string; hash: string } | null {
	const match = /^([0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/.exec(refreshToken);
	if (!match) return null;
	return { familyId: match[1]!, hash: hashRefreshToken(refreshToken) };
}

export function signClientAccessToken(input: {
	userId: string;
	clientId: string;
	role: ClientRole;
	sessionId: string;
}): string {
	return jwt.sign(
		{
			sub: input.userId,
			cid: input.clientId,
			role: input.role,
			sid: input.sessionId,
			jti: crypto.randomUUID(),
		},
		config.CLIENT_JWT_SECRET,
		{
			algorithm: "HS256",
			expiresIn: CLIENT_ACCESS_TOKEN_TTL_SECONDS,
			issuer: CLIENT_TOKEN_ISSUER,
			audience: CLIENT_TOKEN_AUDIENCE,
		},
	);
}

export function verifyClientAccessToken(
	token: string,
): ClientAccessTokenClaims | null {
	let decoded: string | JwtPayload;
	try {
		decoded = jwt.verify(token, config.CLIENT_JWT_SECRET, {
			algorithms: ["HS256"],
			issuer: CLIENT_TOKEN_ISSUER,
			audience: CLIENT_TOKEN_AUDIENCE,
		});
	} catch (error) {
		if (error instanceof jwt.JsonWebTokenError) return null;
		throw error;
	}

	if (typeof decoded === "string") return null;
	const { sub, cid, role, sid, jti, exp } = decoded;
	if (
		typeof sub !== "string" ||
		typeof cid !== "string" ||
		typeof role !== "string" ||
		!isClientRole(role) ||
		typeof sid !== "string" ||
		typeof jti !== "string" ||
		typeof exp !== "number"
	) {
		return null;
	}

	return {
		sub,
		cid,
		role,
		sid,
		jti,
		exp,
	};
}
