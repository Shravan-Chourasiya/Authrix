import {
	REFRESH_TIMEOUT_MS,
	TOKEN_ERROR_STATUSES,
	API_ENDPOINTS,
} from "@/constants";
import { config } from "@/utils/config";
import { authStore } from "@/lib/zustandStore";
import axios from "axios";

declare module "axios" {
	export interface AxiosRequestConfig {
		_retry?: boolean;
		_csrfRetry?: boolean;
	}
}

export const apiInstance = axios.create({
	baseURL: config.SERVER_URL,
	withCredentials: true,
});

let tokenRefreshInProgress = false;
let failedQueue: Array<{
	resolve: () => void;
	reject: (err: unknown) => void;
}> = [];

// ── CSRF token management ─────────────────────────────────────────────────────
const CSRF_STORAGE_KEY = "authrix_csrf";

/**
 * Store the CSRF token in localStorage. Falls back to in-memory if localStorage
 * is unavailable (e.g. private browsing or SSR context).
 */
let csrfTokenMemory: string | null = null;

function getStoredCsrfToken(): string | null {
	try {
		return localStorage.getItem(CSRF_STORAGE_KEY) ?? csrfTokenMemory;
	} catch {
		return csrfTokenMemory;
	}
}

function setStoredCsrfToken(token: string | null): void {
	csrfTokenMemory = token;
	try {
		if (token === null) {
			localStorage.removeItem(CSRF_STORAGE_KEY);
		} else {
			localStorage.setItem(CSRF_STORAGE_KEY, token);
		}
	} catch {
		// Fall back to memory-only if localStorage is unavailable
	}
}

export function setCsrfToken(token: string | null): void {
	setStoredCsrfToken(token);
}

export function getCsrfToken(): string | null {
	return getStoredCsrfToken();
}

// ──────────────────────────────────────────────────────────────────────────────

const processQueue = (error: unknown = null): void => {
	failedQueue.forEach((entry) =>
		error ? entry.reject(error) : entry.resolve(),
	);
	failedQueue = [];
};

const waitForRefresh = (): Promise<void> =>
	new Promise((resolve, reject) => {
		failedQueue.push({ resolve, reject });
	});

const refreshToken = (): Promise<void> => {
	let timeoutId: ReturnType<typeof setTimeout>;

	const refresh = apiInstance
		.post(API_ENDPOINTS.AUTH.TOKEN_REFRESH)
		.then(() => {
			clearTimeout(timeoutId);
			return void 0;
		});

	const timeout = new Promise<never>((_, reject) => {
		timeoutId = setTimeout(
			() => reject(new Error("Token refresh timed out")),
			REFRESH_TIMEOUT_MS,
		);
	});

	return Promise.race([refresh, timeout]);
};

const MUTATING_METHODS = new Set(["post", "put", "patch", "delete"]);

apiInstance.interceptors.request.use((config) => {
	// Read CSRF token from storage at request time (supports page reloads)
	const token = getStoredCsrfToken();
	if (token && config.method && MUTATING_METHODS.has(config.method)) {
		config.headers["x-csrf-token"] = token;
	}
	return config;
});

apiInstance.interceptors.response.use(
	(response) => {
		// Capture CSRF token from header or body
		const headerToken = response.headers["x-csrf-token"];
		const bodyToken =
			response.data?.csrfToken ?? response.data?.data?.csrfToken;
		const incomingToken = headerToken || bodyToken;

		if (incomingToken) {
			setStoredCsrfToken(incomingToken);
		}
		return response;
	},
	async (error) => {
		const originalRequest = error.config;

		if (!originalRequest) {
			return Promise.reject(error);
		}

		const status: number = error.response?.status;
		const errorCode: string | undefined = error.response?.data?.data?.error;
		const isTokenError: boolean =
			error.response?.data?.data?.requiresReAuth === true;

		// ── CSRF recovery ───────────────────────────────────────────────────────
		// If we get CsrfMissing or CsrfInvalid, try to resync the token from
		// GET /auth/me once, then retry the original request once.
		const isCsrfError =
			status === 403 &&
			(errorCode === "CsrfMissing" || errorCode === "CsrfInvalid");

		if (
			isCsrfError &&
			!originalRequest._csrfRetry &&
			originalRequest.url !== API_ENDPOINTS.USER.IS_USER &&
			originalRequest.url !== API_ENDPOINTS.AUTH.TOKEN_REFRESH
		) {
			originalRequest._csrfRetry = true;
			try {
				// Resync CSRF token from /auth/me
				await apiInstance.get(API_ENDPOINTS.USER.IS_USER);
				// Token is captured by the response interceptor above; retry original
				return apiInstance(originalRequest);
			} catch {
				// If resync fails, fall through to normal error handling
				return Promise.reject(error);
			}
		}

		// ── Token refresh logic (existing) ──────────────────────────────────────
		const shouldAttemptRefresh =
			TOKEN_ERROR_STATUSES.has(status) &&
			isTokenError &&
			!originalRequest._retry &&
			!originalRequest.url?.includes(API_ENDPOINTS.AUTH.TOKEN_REFRESH);

		if (!shouldAttemptRefresh) {
			return Promise.reject(error);
		}

		originalRequest._retry = true;

		if (tokenRefreshInProgress) {
			try {
				await waitForRefresh();
				return apiInstance(originalRequest);
			} catch (err) {
				return Promise.reject(err);
			}
		}

		tokenRefreshInProgress = true;

		try {
			await refreshToken();
			processQueue();
			return apiInstance(originalRequest);
		} catch (refreshError) {
			processQueue(refreshError);

			// Clear CSRF token on logout
			setStoredCsrfToken(null);

			// Update Zustand store to log user out (without redirect)
			authStore.getState().setAuthenticated(false);
			authStore.getState().setUser(null);

			return Promise.reject(refreshError);
		} finally {
			tokenRefreshInProgress = false;
		}
	},
);
