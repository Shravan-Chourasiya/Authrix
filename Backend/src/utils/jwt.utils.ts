import jwt, { type JwtPayload } from "jsonwebtoken";
import { config } from "../configs/app.config.js";

export const JWT_ISSUER = "authrix";
export const JWT_AUDIENCE = "authrix-client";
export const JWT_TEMP_AUDIENCE = "authrix-2fa";

const BASE_OPTIONS = {
	algorithms: ["HS256"] as jwt.Algorithm[],
	issuer: JWT_ISSUER,
};

export function verifyAccessToken(token: string): JwtPayload {
	return jwt.verify(token, config.ACCESS_TOKEN_JWT_SECRET, {
		...BASE_OPTIONS,
		audience: JWT_AUDIENCE,
	}) as JwtPayload;
}

export function verifyRefreshToken(token: string): JwtPayload {
	return jwt.verify(token, config.REFRESH_TOKEN_JWT_SECRET, {
		...BASE_OPTIONS,
		audience: JWT_AUDIENCE,
	}) as JwtPayload;
}

export function verifyTempToken(token: string): JwtPayload {
	return jwt.verify(token, config.TEMP_TOKEN_JWT_SECRET, {
		...BASE_OPTIONS,
		audience: JWT_TEMP_AUDIENCE,
	}) as JwtPayload;
}
