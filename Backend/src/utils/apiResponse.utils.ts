import type { Request, Response } from "express";

interface ApiResponse {
	success: boolean;
	data?: object | null;
	message: string;
}
export const standardResponse = (
	success: boolean,
	message: string,
	data: object | null | object[] = null,
): ApiResponse => {
	return {
		success,
		message,
		data,
	};
};

export const isUserResponse = (
	success: boolean,
	message: string,
	isUser: boolean,
	user: object | null,
): ApiResponse => {
	return {
		success,
		message,
		data: {
			isUser,
			user,
		},
	};
};

export const tokenMiddlewareResponse = (
	success: boolean,
	message: string,
	error?: string,
	requiresReAuth: boolean = true,
): ApiResponse => {
	return {
		success,
		message,
		data: {
			error,
			requiresReAuth,
		},
	};
};

/**
 * Set CSRF token header and include it in the response body.
 *
 * The header X-CSRF-Token is exposed via CORS config (cors.config.ts) so the
 * frontend can read it. The token is also included in the JSON body for
 * convenience and compatibility with tools that cannot read custom headers.
 */
export function sendCsrfResponse(
	req: Request,
	res: Response,
	csrfToken: string,
	statusCode: number,
	body: object,
): void {
	res.setHeader("X-CSRF-Token", csrfToken);

	// Always add csrfToken to the body when the body is a plain object
	if (body && typeof body === "object") {
		(body as Record<string, unknown>).csrfToken = csrfToken;
	}

	res.status(statusCode).json(body);
}
