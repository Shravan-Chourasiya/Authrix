import type { Request, NextFunction, Response } from "express";
import type { UserStaticMethods } from "../../../types/mongoModels/user.type.js";
import type { SessionStaticMethods } from "../../../types/mongoModels/session.type.js";
import { standardResponse } from "../../../utils/apiResponse.utils.js";
import {
	getSiteAdminActor,
	isAdmin,
	setAdminAuditContext,
} from "../utils/siteAdminController.utils.js";
import z from "zod";
import { userActionSchema } from "../../../libs/zod/siteAdmin.zodschema.js";
import {
	adminCreateUserSchema,
	adminFilteredUsersQuerySchema,
	adminModifyUserSchema,
	adminUsersQuerySchema,
	assignRoleSchema,
} from "../schemas/siteadmin.zodschema.js";
import { AUTH_OTP_PURPOSES, ROLE_RANK, type UserRole } from "../../../constants.js";
import {
	hashPassword,
	sendAndStoreOTP,
} from "../../auth/utils/authcontroller.utils.js";

type RequestWithUser = Request & { userID?: string };

const USER_LIST_FIELDS =
	"username email role status isVerified createdAt subscriptionType profile";

type AdminTarget = {
	role: unknown;
	status: unknown;
	isDeleted?: boolean;
	isBlackListed?: boolean;
	blackListReason?: unknown;
	blackListedAt?: unknown;
	deletedAt?: unknown;
	deletedBy?: unknown;
	scheduledDeletionAt?: unknown;
	username?: unknown;
	email?: unknown;
	phone?: unknown;
	profile?: {
		firstName?: unknown;
		lastName?: unknown;
		bio?: unknown;
		country?: unknown;
	};
};

function getRoleRank(role: unknown): number | null {
	if (typeof role !== "string" || !Object.prototype.hasOwnProperty.call(ROLE_RANK, role)) {
		return null;
	}
	return ROLE_RANK[role as UserRole];
}

function isActiveAdminTarget(target: AdminTarget): boolean {
	return (
		target.role === "admin" &&
		target.status === "active" &&
		target.isDeleted !== true &&
		target.isBlackListed !== true
	);
}

async function wouldRemoveLastActiveAdmin(
	userModel: UserStaticMethods,
	target: AdminTarget,
): Promise<boolean> {
	if (!isActiveAdminTarget(target)) return false;
	const activeAdmins = await userModel.countDocuments({
		role: "admin",
		status: "active",
		isDeleted: { $ne: true },
		isBlackListed: { $ne: true },
	});
	return activeAdmins <= 1;
}

function ensureActorOutranksTarget(
	admin: NonNullable<ReturnType<typeof getSiteAdminActor>>,
	target: AdminTarget,
	targetId: string,
	res: Response,
): boolean {
	if (admin.userId === targetId) {
		res.status(403).json(
			standardResponse(false, "You cannot modify your own account", null),
		);
		return false;
	}
	const targetRank = getRoleRank(target.role);
	if (targetRank === null || ROLE_RANK[admin.role] <= targetRank) {
		res.status(403).json(
			standardResponse(false, "You cannot manage an equal or higher role", null),
		);
		return false;
	}
	return true;
}

function getAuditChanges(
	target: AdminTarget,
	updates: Record<string, unknown>,
): { field: string; from: unknown; to: unknown }[] {
	return Object.entries(updates).map(([field, to]) => {
		const from = field.startsWith("profile.")
			? target.profile?.[
					field.slice("profile.".length) as keyof NonNullable<
						AdminTarget["profile"]
					>
				]
			: target[field as keyof AdminTarget];
		return { field, from, to };
	});
}

function getTargetUserId(req: Request, res: Response): string | null {
	const userId = req.params.userId;
	if (typeof userId !== "string" || userId.length === 0) {
		res.status(400).json(standardResponse(false, "Missing userId", null));
		return null;
	}
	return userId;
}

function parseUsersQuery<T extends z.ZodType>(
	schema: T,
	query: Request["query"],
	res: Response,
): z.infer<T> | null {
	const parsed = schema.safeParse(query);
	if (!parsed.success) {
		res.status(400).json(
			standardResponse(false, "Invalid user list query", parsed.error.issues),
		);
		return null;
	}
	return parsed.data;
}

export async function getAllUsers(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
) {
	try {
		const admin = getSiteAdminActor(req, res);
		if (!admin) return;

		const query = parseUsersQuery(adminUsersQuerySchema, req.query, res);
		if (!query) return;
		const filter = query.cursor ? { _id: { $gt: query.cursor } } : {};
		const users = await userModel
			.find(filter)
			.select(USER_LIST_FIELDS)
			.sort({ _id: 1 })
			.limit(query.limit + 1)
			.lean();
		const hasNextPage = users.length > query.limit;
		const items = hasNextPage ? users.slice(0, query.limit) : users;
		const lastItem = items[items.length - 1];
		const nextCursor = hasNextPage && lastItem ? String(lastItem._id) : null;

		return res
			.status(200)
			.json(
				standardResponse(true, "Users fetched successfully", {
					items,
					nextCursor,
				}),
			);
	} catch (err) {
		next(err);
	}
}

export async function getFilteredUsers(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
) {
	try {
		const admin = getSiteAdminActor(req, res);
		if (!admin) return;

		const query = parseUsersQuery(adminFilteredUsersQuerySchema, req.query, res);
		if (!query) return;
		const filter: Record<string, unknown> = { status: query.status };
		if (query.cursor) filter._id = { $gt: query.cursor };

		const users = await userModel
			.find(filter)
			.select(USER_LIST_FIELDS)
			.sort({ _id: 1 })
			.limit(query.limit + 1)
			.lean();
		const hasNextPage = users.length > query.limit;
		const items = hasNextPage ? users.slice(0, query.limit) : users;
		const lastItem = items[items.length - 1];
		const nextCursor = hasNextPage && lastItem ? String(lastItem._id) : null;

		return res
			.status(200)
			.json(
				standardResponse(true, "Users fetched successfully", {
					items,
					nextCursor,
				}),
			);
	} catch (err) {
		next(err);
	}
}

export async function getUserById(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
) {
	try {
		const admin = getSiteAdminActor(req, res);
		if (!admin) return;

		const userId = getTargetUserId(req, res);
		if (!userId) return;
		const user = await userModel
			.findById(userId)
			.select("-passwordHash -lastPassword -twoFASecret")
			.lean();
		if (!user) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}

		return res
			.status(200)
			.json(standardResponse(true, "User fetched successfully", user));
	} catch (err) {
		next(err);
	}
}

export async function userAction(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
	sessionModel: SessionStaticMethods,
) {
	try {
		const admin = getSiteAdminActor(req, res);
		if (!admin) return;

		const userId = getTargetUserId(req, res);
		if (!userId) return;
		const { action, reason }: z.infer<typeof userActionSchema> = req.body;

		// moderators can only suspend
		if (!isAdmin(admin) && action !== "suspend") {
			return res
				.status(403)
				.json(
					standardResponse(false, "Moderators can only suspend users", null),
				);
		}

		const target = await userModel
			.findById(userId)
			.select(
				"role status isDeleted isBlackListed blackListReason blackListedAt deletedAt deletedBy scheduledDeletionAt",
			)
			.lean();
		if (!target) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}

		if (
			admin.role === "admin" &&
			(action === "suspend" || action === "blacklist" || action === "delete") &&
			(await wouldRemoveLastActiveAdmin(userModel, target as AdminTarget))
		) {
			return res
				.status(409)
				.json(standardResponse(false, "Cannot remove the last active admin", null));
		}
		if (!ensureActorOutranksTarget(admin, target as AdminTarget, userId, res)) {
			return;
		}

		const now = new Date();
		let update: Record<string, unknown> = {};

		switch (action) {
			case "suspend":
				update = { status: "suspended" };
				break;
			case "blacklist":
				update = {
					status: "suspended",
					isBlackListed: true,
					blackListReason: reason || "No reason provided",
					blackListedAt: now,
				};
				break;
			case "delete":
				update = {
					isDeleted: true,
					status: "deleted",
					deletedAt: now,
					deletedBy: admin.userId,
					scheduledDeletionAt: new Date(
						now.getTime() + 30 * 24 * 60 * 60 * 1000,
					),
				};
				break;
		}

		await sessionModel.revokeAllUserSessions(
			String(userId),
			`Admin action: ${action}`,
		);
		const updated = await userModel
			.findByIdAndUpdate(userId, { $set: update }, { new: true })
			.select("-passwordHash -lastPassword -twoFASecret");
		if (!updated) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}

		setAdminAuditContext(
			req,
			userId,
			getAuditChanges(target as AdminTarget, update),
		);

		return res
			.status(200)
			.json(standardResponse(true, `User ${action} successful`, updated));
	} catch (err) {
		next(err);
	}
}

export async function restoreUser(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
) {
	try {
		const admin = getSiteAdminActor(req, res);
		if (!admin) return;

		if (!isAdmin(admin)) {
			return res
				.status(403)
				.json(standardResponse(false, "Only admins can restore users", null));
		}

		const userId = getTargetUserId(req, res);
		if (!userId) return;
		const updated = await userModel
			.findByIdAndUpdate(
				userId,
				{
					$set: { isDeleted: false, status: "active", isBlackListed: false },
					$unset: {
						deletedAt: "",
						scheduledDeletionAt: "",
						blackListReason: "",
						blackListedAt: "",
					},
				},
				{ new: true },
			)
			.select("-passwordHash -lastPassword -twoFASecret");

		if (!updated) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}

		return res
			.status(200)
			.json(standardResponse(true, "User restored successfully", updated));
	} catch (err) {
		next(err);
	}
}
// ================================================ NEWLY ADDED =============================================
export async function modifyUser(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
) {
	try {
		const admin = getSiteAdminActor(req, res);
		if (!admin) return;
		if (!isAdmin(admin)) {
			return res
				.status(403)
				.json(standardResponse(false, "Only admins can modify users", null));
		}

		const userId = getTargetUserId(req, res);
		if (!userId) return;
		const { username, email, phone, profile }: z.infer<
			typeof adminModifyUserSchema
		> = req.body;
		const target = await userModel
			.findById(userId)
			.select("role status isDeleted isBlackListed username email phone profile")
			.lean();
		if (!target) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}
		if (!ensureActorOutranksTarget(admin, target as AdminTarget, userId, res)) {
			return;
		}

		const updates: Record<string, unknown> = {};
		if (username !== undefined) updates.username = username;
		if (email !== undefined) updates.email = email;
		if (phone !== undefined) updates.phone = phone;
		if (profile !== undefined) {
			for (const [field, value] of Object.entries(profile)) {
				updates[`profile.${field}`] = value;
			}
		}

		if (Object.keys(updates).length === 0) {
			return res
				.status(400)
				.json(standardResponse(false, "No fields provided for update", null));
		}

		const updated = await userModel
			.findByIdAndUpdate(
				userId,
				{ $set: updates },
				{ new: true, runValidators: true },
			)
			.select("-passwordHash -lastPassword -twoFASecret");
		if (!updated) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}

		setAdminAuditContext(
			req,
			userId,
			getAuditChanges(target as AdminTarget, updates),
		);
		return res
			.status(200)
			.json(standardResponse(true, "User updated successfully", updated));
	} catch (err) {
		next(err);
	}
}

export async function createUser(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
) {
	try {
		const admin = getSiteAdminActor(req, res);
		if (!admin) return;
		if (!isAdmin(admin)) {
			return res
				.status(403)
				.json(standardResponse(false, "Only admins can create users", null));
		}

		const {
			username,
			email,
			password,
			role = "user",
		}: z.infer<typeof adminCreateUserSchema> = req.body;
		if (ROLE_RANK[role] > ROLE_RANK[admin.role]) {
			return res
				.status(403)
				.json(standardResponse(false, "Cannot assign a higher role", null));
		}

		const existing = await userModel.findByEmail(email);
		if (existing) {
			return res
				.status(409)
				.json(standardResponse(false, "Email already in use", null));
		}

		const passwordHash = await hashPassword(password);
		const user = await userModel.create({
			username,
			email,
			passwordHash,
			role,
			status: "active",
			isVerified: true,
			verifiedAt: new Date(),
			subscriptionType: "Free",
		});

		setAdminAuditContext(req, String(user._id), [
			{ field: "username", from: undefined, to: username },
			{ field: "email", from: undefined, to: email },
			{ field: "role", from: undefined, to: role },
			{ field: "status", from: undefined, to: "active" },
		]);
		return res.status(201).json(
			standardResponse(true, "User created successfully", {
				userId: user._id,
				username: user.username,
				email: user.email,
			}),
		);
	} catch (err) {
		next(err);
	}
}

export async function forcePasswordReset(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
	sessionModel: SessionStaticMethods,
) {
	try {
		const admin = getSiteAdminActor(req, res);
		if (!admin) return;
		if (!isAdmin(admin)) {
			return res
				.status(403)
				.json(
					standardResponse(
						false,
						"Only admins can force password resets",
						null,
					),
				);
		}

		const userId = getTargetUserId(req, res);
		if (!userId) return;

		const user = await userModel
			.findById(userId)
			.select("email role status isDeleted isBlackListed")
			.lean();
		if (!user) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}
		if (!ensureActorOutranksTarget(admin, user as AdminTarget, userId, res)) {
			return;
		}

		await sessionModel.revokeAllUserSessions(
			userId,
			"Admin requested password reset",
		);
		const resetEmail = await sendAndStoreOTP(
			user.email,
			AUTH_OTP_PURPOSES.FORGOT_PASSWORD_INIT,
			userId,
			"resetPassword",
		);
		if (!resetEmail.success) {
			return res
				.status(502)
				.json(
					standardResponse(
						false,
						resetEmail.message || "Unable to send password reset email",
						null,
					),
				);
		}

		setAdminAuditContext(req, userId, [
			{ field: "passwordResetEmailStatus", from: "notSent", to: "sent" },
		]);
		return res
			.status(200)
			.json(standardResponse(true, "Password reset email sent successfully", null));
	} catch (err) {
		next(err);
	}
}

export async function assignUserRole(
	req: RequestWithUser,
	res: Response,
	next: NextFunction,
	userModel: UserStaticMethods,
	sessionModel: SessionStaticMethods,
) {
	try {
		const admin = getSiteAdminActor(req, res);
		if (!admin) return;
		if (!isAdmin(admin)) {
			return res
				.status(403)
				.json(standardResponse(false, "Only admins can assign roles", null));
		}

		const userId = getTargetUserId(req, res);
		if (!userId) return;
		const { role }: z.infer<typeof assignRoleSchema> = req.body;
		const target = await userModel
			.findById(userId)
			.select("role status isDeleted isBlackListed")
			.lean();
		if (!target) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}
		if (
			admin.role === "admin" &&
			target.role === "admin" &&
			role !== "admin" &&
			(await wouldRemoveLastActiveAdmin(userModel, target as AdminTarget))
		) {
			return res
				.status(409)
				.json(standardResponse(false, "Cannot remove the last active admin", null));
		}
		if (!ensureActorOutranksTarget(admin, target as AdminTarget, userId, res)) {
			return;
		}
		if (ROLE_RANK[role] > ROLE_RANK[admin.role]) {
			return res
				.status(403)
				.json(standardResponse(false, "Cannot assign a higher role", null));
		}
		if (target.role === role) {
			return res
				.status(200)
				.json(standardResponse(true, "Role already assigned", null));
		}

		await sessionModel.revokeAllUserSessions(
			userId,
			"Admin changed user role",
		);
		const updated = await userModel
			.findByIdAndUpdate(userId, { $set: { role } }, { new: true })
			.select("-passwordHash -lastPassword -twoFASecret");
		if (!updated) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}

		setAdminAuditContext(req, userId, [
			{ field: "role", from: target.role, to: role },
		]);
		return res
			.status(200)
			.json(standardResponse(true, "Role assigned successfully", updated));
	} catch (err) {
		next(err);
	}
}
