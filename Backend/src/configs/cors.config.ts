import { config } from "./app.config.js";

/**
 * CORS configuration for the Express app.
 *
 * Key settings:
 * - origin: an allow-list of trusted origins (from ALLOWED_ORIGINS env var)
 * - credentials: true enables the browser to send cookies and auth headers
 * - exposedHeaders: ["X-CSRF-Token"] allows JavaScript to read the CSRF token
 *   from the response header (without this, the browser hides it)
 * - optionsSuccessStatus: 200 instead of 204 for legacy browsers (IE11, SmartTVs)
 */
export const corsOptions = {
	origin: config.ALLOWED_ORIGINS,
	credentials: true,
	exposedHeaders: ["X-CSRF-Token"],
	optionsSuccessStatus: 200,
};
