import { type Request, type Response, type NextFunction, type RequestHandler } from "express";
import type { StatusClass } from "../modules/metrics/types/rawEvent.type.js";
import type { RawAdminEventModel, AdminRole } from "../modules/siteadmin/models/adminEvent.type.js";
import { logger } from "../utils/logger.utils.js";
import { truncateIpAddress } from "../utils/ipPrivacy.utils.js";

// Status-class helper mirrored from metricsCollector (kept local — importing
// across feature boundaries for a two-line fn isn't worth the coupling).
function toStatusClass(code: number): StatusClass {
	if (code < 300) return "2xx";
	if (code < 400) return "3xx";
	if (code < 500) return "4xx";
	return "5xx";
}

type AdminEventRequest = Request & {
	userID?: string;
	siteAdminUser?: { userId: string; role: AdminRole };
	_adminRole?: AdminRole;
	_adminTargetUserId?: string;
	_adminChanges?: { field: string; from: unknown; to: unknown }[];
	_reqStartAt?: [number, number]; // process.hrtime() tuple
};

type AdminEventInput = {
	req: AdminEventRequest;
	statusClass: StatusClass;
	httpStatusCode?: number;
	errorCode?: string;
};

function readErrorCode(res: Response): string | undefined {
	const code = res.locals.errorCode as unknown;
	return typeof code === "string" ? code : undefined;
}

/**
 * Records one admin-event document per request to a site-admin route.
 *
 * Runs after the router-level role middleware, so every finished request has
 * a verified adminId + role. This deliberately does NOT run globally.
 *
 * Mirrors metricsCollector's finish/close contract:
 *   - "finish"  — normal completion; reads res.locals.errorCode stamped by the
 *                 error handler and persists it into the event's `error` field.
 *   - "close"   — fires after finish AND when the client cancels mid-flight; a
 *                 close without a prior finish means aborted (no HTTP status).
 */
export function createAdminMetricsMiddleware(
	adminEventModel: RawAdminEventModel,
): RequestHandler {
	return function adminMetricsMiddleware(
		req: AdminEventRequest,
		res: Response,
		next: NextFunction,
	): void {
		req._reqStartAt = process.hrtime();

		const recordEvent = (event: AdminEventInput): void => {
			// Only record requests that passed the router-level role check.
			if (!req.userID || !req._adminRole) return;

			const hrDiff = process.hrtime(req._reqStartAt);
			const durationMs = Math.round(hrDiff[0] * 1_000 + hrDiff[1] / 1_000_000);
			const storedIp = req.ip ? truncateIpAddress(req.ip) : undefined;

			adminEventModel
				.create({
					timestamp:      new Date(),
					adminId:        req.userID,
					role:           req._adminRole,
					route:          req.baseUrl + req.path || req.originalUrl || "unknown",
					method:         req.method,
					...(event.httpStatusCode !== undefined && { httpStatusCode: event.httpStatusCode }),
					statusClass:    event.statusClass,
					durationMs,
					...(event.errorCode && { error: event.errorCode }),
					...(storedIp && { ip: storedIp }),
					...(req._adminTargetUserId && {
						targetUserId: req._adminTargetUserId,
					}),
					...(req._adminChanges?.length && {
						changes: req._adminChanges.filter(
							(change) =>
								!/(password|token|secret|otp|credential|hash)/i.test(
									change.field,
								),
						),
					}),
				})
				.catch((err: unknown) => {
					// Fire-and-forget — never block or fail the admin response.
					const e = err as { message?: string; stack?: string };
					logger.error("admin_event_write_failed", {
						source: "adminMetricsCollector",
						event: "admin_event_write_failed",
						adminId: req.userID,
						route: req.baseUrl + req.path || req.originalUrl || "unknown",
						method: req.method,
						statusClass: event.statusClass,
						durationMs,
						errMessage: e.message,
						errStack: e.stack,
						timestamp: new Date().toISOString(),
					});
				});
		};

		let finished = false;

		res.on("finish", () => {
			if (finished) return;
			finished = true;
			if (!req.userID || !req._adminRole || !req.siteAdminUser) return;

			const statusCode = res.statusCode;
			const errorCode = readErrorCode(res);

			recordEvent({
				req,
				statusClass: toStatusClass(statusCode),
				httpStatusCode: statusCode,
				...(errorCode && { errorCode }),
			});
		});

		res.on("close", () => {
			if (finished) return;
			if (!req.userID || !req._adminRole || !req.siteAdminUser) return;

			recordEvent({
				req,
				statusClass: "aborted",
			});
		});

		next();
	};
}
