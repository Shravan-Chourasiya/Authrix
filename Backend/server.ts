import "dotenv/config";
import { app } from "./src/app.js";
import { config } from "./src/configs/app.config.js";
import { redisClient } from "./src/configs/redis.init.js";
import { logger } from "./src/utils/logger.utils.js";

// One bad async error must not kill the whole API for every friend using it.
process.on("unhandledRejection", (reason: unknown) => {
	logger.error("UNHANDLED REJECTION — shutting down:", { reason });
	shutdown("unhandledRejection", 1).catch(() => process.exit(1));
});

process.on("uncaughtException", (err: Error) => {
	logger.error("UNCAUGHT EXCEPTION — shutting down:", {
		message: err.message,
		stack: err.stack,
	});
	shutdown("uncaughtException", 1).catch(() => process.exit(1));
});

const server = app.listen(config.PORT, () => {
	logger.info(`Server running on http://localhost:${config.PORT}`);
});

// Graceful shutdown — let in-flight requests finish, then close Redis + HTTP.
async function shutdown(signal: string, exitCode = 0) {
	logger.info(`\n${signal} received. Shutting down gracefully...`);
	server.close(() => {
		void (async () => {
			try {
				await redisClient.quit();
			} catch (err) {
				logger.error("Error closing Redis:", { err });
			}
			process.exit(exitCode);
		})();
	});
	// Force-exit if connections refuse to drain
	setTimeout(() => process.exit(exitCode || 1), 10000).unref();
}

process.on("SIGTERM", () => {
	void shutdown("SIGTERM");
});
process.on("SIGINT", () => {
	void shutdown("SIGINT");
});
