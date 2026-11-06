import "dotenv/config";
import type { Config } from "../types/config.interface.js";
import { getEnvVar, getEnvVarArr } from "../utils/configenv.utils.js";
export const config: Config = {
	PORT: getEnvVar("PORT"),
	BASE_URL: getEnvVar("BASE_URL"),
	MONGO_URI: getEnvVar("MONGO_URI"),
	DB_NAME: getEnvVar("DB_NAME"),
	CLIENT_MONGO_DB_URI: getEnvVar("CLIENT_MONGO_DB_URI"),
	CLIENT_DB_NAME: getEnvVar("CLIENT_DB_NAME"),
	...(process.env.PG_DB_URI && { POSTGRES_DB_URI: process.env.PG_DB_URI }),
	REFRESH_TOKEN_JWT_SECRET: getEnvVar("REFRESH_TOKEN_JWT_SECRET"),
	ACCESS_TOKEN_JWT_SECRET: getEnvVar("ACCESS_TOKEN_JWT_SECRET"),
	CLIENT_JWT_SECRET: getEnvVar("CLIENT_JWT_SECRET"),
	TEMP_TOKEN_JWT_SECRET: getEnvVar("TEMPORARY_JWT_SECRET"),
	NODE_ENV: getEnvVar("NODE_ENV"),
	GMAIL_USER_EMAIL: getEnvVar("GMAIL_USER_EMAIL"),
	GMAIL_REFRESH_TOKEN: getEnvVar("GMAIL_REFRESH_TOKEN"),
	GMAIL_CLIENT_ID: getEnvVar("GMAIL_CLIENT_ID"),
	GMAIL_CLIENT_SECRET: getEnvVar("GMAIL_CLIENT_SECRET"),
	TWILIO_ACCOUNT_SID: getEnvVar("TWILIO_ACCOUNT_SID"),
	TWILIO_AUTH_TOKEN: getEnvVar("TWILIO_AUTH_TOKEN"),
	TWILIO_PHONE_NUMBER: getEnvVar("TWILIO_PHONE_NUMBER"),
	OTP_SALT: getEnvVar("OTP_SALT"),
	API_BASE_URL: getEnvVar("API_BASE_URL"),
	ALLOWED_ORIGINS: getEnvVarArr("ALLOWED_ORIGINS"),
	CLOUDINARY_URL: getEnvVar("CLOUDINARY_URL"),
	RAZORPAY_KEY_ID: getEnvVar("RAZORPAY_KEY_ID"),
	RAZORPAY_KEY_SECRET: getEnvVar("RAZORPAY_KEY_SECRET"),
	RAZORPAY_WEBHOOK_SECRET: getEnvVar("RAZORPAY_WEBHOOK_SECRET"),
	TOTP_ENC_KEY: getEnvVar("TOTP_ENC_KEY"),
	APP_NAME: process.env.APP_NAME || "Authrix",
	API_KEY_PEPPER: (() => {
		const pepper = getEnvVar("API_KEY_PEPPER");
		if (pepper.length < 32) {
			throw new Error("API_KEY_PEPPER must be at least 32 characters long");
		}
		return pepper;
	})(),
};
