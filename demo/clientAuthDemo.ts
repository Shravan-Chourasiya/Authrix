import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredEnv(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`Missing required environment variable: ${name}`);
	return value;
}

function requiredString(value: unknown, name: string): string {
	if (typeof value !== "string" || value.length === 0) {
		throw new Error(`The API response did not include ${name}`);
	}
	return value;
}

async function main(): Promise<void> {
	const baseUrl = (
		process.env.AUTHRIX_BASE_URL || "http://localhost:3000/api/v1"
	).replace(/\/+$/, "");
	const apiKey = requiredEnv("AUTHRIX_API_KEY");
	const email = requiredEnv("AUTHRIX_DEMO_EMAIL");
	const password = requiredEnv("AUTHRIX_DEMO_PASSWORD");
	const username = requiredEnv("AUTHRIX_DEMO_USERNAME");

	async function request(
		path: string,
		body: JsonObject,
		accessToken?: string,
	): Promise<unknown> {
		const response = await fetch(`${baseUrl}${path}`, {
			method: "POST",
			headers: {
				"x-api-key": apiKey,
				"content-type": "application/json",
				...(accessToken && { authorization: `Bearer ${accessToken}` }),
			},
			body: JSON.stringify(body),
		});
		const result: unknown = await response.json();
		if (!response.ok || !isJsonObject(result) || result.success !== true) {
			throw new Error(`${path} failed with HTTP ${response.status}`);
		}
		return result.data;
	}

	const prompts = createInterface({ input: stdin, output: stdout });
	try {
		await request("/client/auth/register", { username, email, password });
		console.log("Registration request accepted; check the email for its OTP.");
		const otp = await prompts.question("Registration OTP: ");
		await request("/client/auth/otp/verify?purpose=ve-em-or", { email, otp });
		console.log("Email verified.");

		const loginData = await request("/client/auth/login", { email, password });
		if (!isJsonObject(loginData)) throw new Error("Login response is invalid");
		let accessToken = requiredString(loginData.accessToken, "accessToken");
		let refreshToken = requiredString(loginData.refreshToken, "refreshToken");
		console.log("Login completed.");

		const verification = await request("/client/auth/token/verify", {
			accessToken,
		});
		if (!isJsonObject(verification) || verification.active !== true) {
			throw new Error("The access token is not active");
		}
		console.log("Access token verified.");

		const refreshed = await request("/client/auth/token/refresh", {
			refreshToken,
		});
		if (!isJsonObject(refreshed)) {
			throw new Error("Refresh response is invalid");
		}
		accessToken = requiredString(refreshed.accessToken, "accessToken");
		refreshToken = requiredString(refreshed.refreshToken, "refreshToken");
		console.log("Refresh token rotated.");

		await request(
			"/client/auth/logout",
			{ refreshToken },
			accessToken,
		);
		console.log("Session logged out.");
	} finally {
		prompts.close();
	}
}

main().catch((error: unknown) => {
	console.error(
		"Client auth demo failed:",
		error instanceof Error ? error.message : "Unexpected error",
	);
	process.exitCode = 1;
});
