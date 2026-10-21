import type { NextFunction, Request, RequestHandler, Response } from "express";
import { standardResponse } from "../../../utils/apiResponse.utils.js";
import { AppError } from "../../../types/errors.interface.js";
import type { UserStaticMethods } from "../../../types/mongoModels/user.type.js";
import { ROLE_RANK, type UserRole } from "../../../constants.js";
import type { AdminRole } from "../models/adminEvent.type.js";

// ─── Hard window cap for raw_events queries ───────────────────────────────────
// Per-dimension site-admin routes (route/error/latency breakdowns) keep reading
// raw_events because rollups only carry time-bucket aggregates. Scanning raw at
// 90-day volume is the exact cost the rollup migration removes, so those routes
// are capped at 7 days — a caller asking for more gets a hard 400, not a soft
// truncation that silently changes what admin analytics show.
const MAX_RAW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function applyHardWindowCap(from?: Date, to?: Date): void {
	if (!from && !to) return; // no window requested — leave to the route default

	const f = from ?? new Date(to!.getTime() - MAX_RAW_WINDOW_MS);
	const t = to ?? new Date(f.getTime() + MAX_RAW_WINDOW_MS);

	if (t.getTime() - f.getTime() > MAX_RAW_WINDOW_MS) {
		throw new AppError(
			"WINDOW_TOO_LARGE",
			"Window too large. Maximum 7 days for route/dimension analytics.",
			400,
		);
	}
}

export type AdminAuditChange = {
	field: string;
	from: unknown;
	to: unknown;
};

type RequestWithUser = Request & {
	userID?: string;
	siteAdminUser?: ResolvedAdmin;
	_adminRole?: AdminRole;
	_adminTargetUserId?: string;
	_adminChanges?: AdminAuditChange[];
};

export type ResolvedAdmin = {
	userId: string;
	role: AdminRole;
};

export function getSiteAdminActor(
	req: RequestWithUser,
	res: Response,
): ResolvedAdmin | null {
	if (!req.siteAdminUser) {
		res.status(401).json(standardResponse(false, "Unauthorized", null));
		return null;
	}
	return req.siteAdminUser;
}

export function createRequireRole(userModel: UserStaticMethods) {
	return (minRole: Extract<UserRole, AdminRole>): RequestHandler =>
		async (req: RequestWithUser, res: Response, next: NextFunction) => {
			try {
				const userId = req.userID;
				if (!userId) {
					res.status(401).json(standardResponse(false, "Unauthorized", null));
					return;
				}

				const user = await userModel
					.findById(userId)
					.select("role status isDeleted isBlackListed");
				if (!user) {
					res.status(401).json(standardResponse(false, "Unauthorized", null));
					return;
				}
				if (
					user.status !== "active" ||
					user.isDeleted === true ||
					user.isBlackListed === true
				) {
					res.status(403).json(
						standardResponse(false, "Account is not active", null),
					);
					return;
				}

				const roles: unknown[] = Array.isArray(user.role)
					? user.role
					: [user.role];
				const role: AdminRole | null = roles.includes("admin")
					? "admin"
					: roles.includes("moderator")
						? "moderator"
						: null;
				if (!role || ROLE_RANK[role] < ROLE_RANK[minRole]) {
					res.status(403).json(
						standardResponse(false, "Forbidden: insufficient permissions", null),
					);
					return;
				}

				req.siteAdminUser = { userId, role };
				req._adminRole = role;
				next();
			} catch (error) {
				next(error);
			}
		};
}

export function setAdminAuditContext(
	req: Request,
	targetUserId: string,
	changes: AdminAuditChange[] = [],
): void {
	const adminReq = req as RequestWithUser;
	adminReq._adminTargetUserId = targetUserId;
	adminReq._adminChanges = changes.filter(
		(change) => !/(password|token|secret|otp|credential|hash)/i.test(change.field),
	);
}

export function isAdmin(admin: ResolvedAdmin): boolean {
	return admin.role === "admin";
}
