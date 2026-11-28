import { defineConfig } from "drizzle-kit";
import "dotenv/config";

const connectionString = process.env.PG_DB_URI;
if (!connectionString) {
	throw new Error("PG_DB_URI is required to run Drizzle Kit commands");
}

export default defineConfig({
	schema: "./src/modules/clientauth/schemas/clientUserPostgres.schema.ts",
	out: "./migrations/tenant",
	dialect: "postgresql",
	dbCredentials: {
		url: connectionString,
	},
});
