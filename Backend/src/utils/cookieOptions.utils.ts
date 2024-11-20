/**
 * Cookie options utilities for session and authentication cookies.
 *
 * **DEP-M1**: SameSite=Lax with same-origin proxy deployment pattern to avoid
 * third-party cookie blocking in Safari and Chrome.
 *
 * All cookies are HttpOnly (never readable from JavaScript) and Secure in
 * production (HTTPS only). When deployed, the frontend proxies `/api/*` to the
 * backend, so cookies become first-party and `SameSite=Lax` prevents CSRF
 * without breaking login flows.
 */

import type { CookieOptions } from "express";

/**
 * Cookie types with their specific lifetimes and clearing semantics.
 */
export type CookieName = "acToken" | "rfToken" | "devid" | "tempToken";

/**
 * Access token: 10 minutes. Short-lived JWT for authenticated requests.
 */
const AC_TOKEN_MAX_AGE = 10 * 60 * 1000;

/**
 * Refresh token: 7 days. Used to rotate access tokens and prove session ownership.
 */
const RF_TOKEN_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/**
 * Device identifier: 10 minutes. Used by profile-update rate limiter to key by device.
 */
const DEVID_MAX_AGE = 10 * 60 * 1000;

/**
 * Temporary token: 10 minutes. Issued during 2FA login flow; replaced by real
 * session tokens after verification.
 */
const TEMP_TOKEN_MAX_AGE = 10 * 60 * 1000;

/**
 * Returns Express cookie options for the specified cookie type.
 *
 * **Deployment pattern (Option 1):**
 * - Frontend proxies `/api/*` to backend → same origin
 * - `SameSite=Lax` prevents CSRF on cross-site POST while allowing cookies on
 *   same-site navigation (login form submit works)
 * - No `domain` attribute → cookie scoped to exact origin (no subdomain sharing)
 *
 * **Local development:**
 * - Backend runs on `localhost:3000`, frontend on `localhost:5173`
 * - `Secure=false` allows cookies over HTTP
 * - `SameSite=Lax` still works because both are `localhost`
 *
 * @param cookieName - The cookie to configure
 * @returns Express CookieOptions with httpOnly, secure, sameSite, maxAge
 */
export function getCookieOptions(cookieName: CookieName): CookieOptions {
	// Lazy-load config only when function is called, not at module load time
	const isProduction = process.env.NODE_ENV === "production";

	const baseOptions: CookieOptions = {
		httpOnly: true,
		secure: isProduction,
		sameSite: "lax", // DEP-M1: same-origin proxy makes this safe
		path: "/",
	};

	switch (cookieName) {
		case "acToken":
			return { ...baseOptions, maxAge: AC_TOKEN_MAX_AGE };
		case "rfToken":
			return { ...baseOptions, maxAge: RF_TOKEN_MAX_AGE };
		case "devid":
			return { ...baseOptions, maxAge: DEVID_MAX_AGE };
		case "tempToken":
			return { ...baseOptions, maxAge: TEMP_TOKEN_MAX_AGE };
	}
}

/**
 * Returns Express options for clearing a cookie. Must match the original
 * `path`, `domain` and `sameSite` options, or the browser will not remove it.
 *
 * @param cookieName - The cookie to clear
 * @returns Express CookieOptions for res.clearCookie()
 */
export function getClearCookieOptions(cookieName: CookieName): CookieOptions {
	const isProduction = process.env.NODE_ENV === "production";

	// Clearing options must match setting options exactly, except maxAge is omitted
	return {
		httpOnly: true,
		secure: isProduction,
		sameSite: "lax",
		path: "/",
	};
}
