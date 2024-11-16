/**
 * Validates and retrieves environment variables.
 * Instead of throwing at import time, we collect missing variables
 * so we can show a helpful error screen.
 */

const missingVars: string[] = [];

export function getEnvVar(name: string): string {
	const value = import.meta.env[name];
	if (!value) {
		if (!missingVars.includes(name)) {
			missingVars.push(name);
		}
		return ""; // Return empty string to avoid breaking import
	}
	return value;
}

export function getEnvVarNum(name: string): number {
	const val = import.meta.env[name];
	const value = Number(val);
	if (!val || isNaN(value)) {
		if (!missingVars.includes(name)) {
			missingVars.push(name);
		}
		return 0; // Return 0 to avoid breaking import
	}
	return value;
}

export function getEnvVarArr(name: string): string[] {
	const value: string = import.meta.env[name] as string;
	if (!value) {
		if (!missingVars.includes(name)) {
			missingVars.push(name);
		}
		return []; // Return empty array to avoid breaking import
	}
	return value.split(",").map((origin) => origin.trim());
}

export function getCookieVar(name: string): object {
	const value = import.meta.env[name];
	if (!value) {
		if (!missingVars.includes(name)) {
			missingVars.push(name);
		}
		return {}; // Return empty object to avoid breaking import
	}
	try {
		const val = JSON.parse(value);
		val.expires = new Date(Date.now() + val.maxAge);
		return val;
	} catch (error) {
		console.error(`Invalid JSON in environment variable: ${name}`, error);
		if (!missingVars.includes(name)) {
			missingVars.push(name);
		}
		return {};
	}
}

/**
 * Returns array of missing environment variable names.
 * Call this after importing config to check if any required vars are missing.
 */
export function getMissingEnvVars(): string[] {
	return [...missingVars];
}

/**
 * Returns true if all required environment variables are present.
 */
export function hasRequiredEnvVars(): boolean {
	return missingVars.length === 0;
}
