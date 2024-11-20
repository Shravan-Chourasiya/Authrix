import type { NextFunction, Request, Response } from "express";
import z from "zod";
import { standardResponse } from "../../../utils/apiResponse.utils.js";
import {
	adminAddNewUserSchema,
	adminFilteredUserListQuerySchema,
	adminModifyUserSchema,
	adminSetUserPasswordSchema,
	adminUserListQuerySchema,
} from "../../../libs/zod/clientAdmin.zodschema.js";
import type { ClientUser as _ClientUser } from "../types/userMongo.type.js";
import type {
	TenantStore,
	TenantUserRecord,
} from "../types/tenantStore.type.js";
import type { ClientSessionStaticMethods } from "../types/clientSession.type.js";
import { resolveClientId } from "../utils/clientAdminController.utils.js";
import { clientUserUtils } from "../utils/clientUserUtils.js";
import { AUTH_CONSTANTS } from "../../../constants.js";

type RequestWithApiOwner = Request & { apiOwnerId?: string };

function toAdminUser(user: TenantUserRecord) {
	return {
		_id: user._id,
		clientId: user.clientId,
		email: user.email,
		...(user.username !== undefined && { username: user.username }),
		emailVerified: user.emailVerified,
		authProvider: user.authProvider,
		role: user.role,
		status: user.status,
		profile: user.profile,
		createdAt: user.createdAt,
		updatedAt: user.updatedAt,
	};
}

export async function getAllUsersList(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	tenantStore: TenantStore,
) {
	try {
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		const parsedQuery = adminUserListQuerySchema.safeParse(req.query);
		if (!parsedQuery.success) {
			return res
				.status(400)
				.json(
					standardResponse(
						false,
						"Invalid pagination query",
						parsedQuery.error.issues,
					),
				);
		}

		const { limit, cursor } = parsedQuery.data;
		const page = await tenantStore.listUsers({
			clientId,
			limit,
			...(cursor ? { cursor } : {}),
		});
		return res.status(200).json(
			standardResponse(true, "Users fetched successfully", {
				...page,
				items: page.items.map(toAdminUser),
			}),
		);
	} catch (error: unknown) {
		next(error);
	}
}

export async function getFilteredUsersList(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	tenantStore: TenantStore,
) {
	try {
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		const parsedQuery = adminFilteredUserListQuerySchema.safeParse(req.query);
		if (!parsedQuery.success) {
			return res
				.status(400)
				.json(
					standardResponse(
						false,
						"Invalid user filter or pagination query",
						parsedQuery.error.issues,
					),
				);
		}

		const { status, limit, cursor } = parsedQuery.data;
		const page = await tenantStore.listUsers({
			clientId,
			limit,
			...(cursor ? { cursor } : {}),
			status,
		});
		return res.status(200).json(
			standardResponse(true, "Users fetched successfully", {
				...page,
				items: page.items.map(toAdminUser),
			}),
		);
	} catch (error: unknown) {
		next(error);
	}
}

export async function modifyUser(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	tenantStore: TenantStore,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { userId } = req.params;
		const { userNewData }: z.infer<typeof adminModifyUserSchema> = req.body;
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		if (typeof userId !== "string" || !userId || !userNewData) {
			return res
				.status(400)
				.json(standardResponse(false, "Missing required fields", null));
		}

		const updates: Record<string, unknown> = {};
		for (const field of ["email", "username", "role", "status"] as const) {
			const value = userNewData[field];
			if (value !== undefined) updates[field] = value;
		}
		if (userNewData.profile) {
			for (const field of [
				"firstName",
				"lastName",
				"avatarUrl",
				"bio",
				"dateOfBirth",
				"phoneNumber",
			] as const) {
				const value = userNewData.profile[field];
				if (value !== undefined) {
					updates[`profile.${field}`] =
						field === "dateOfBirth" ? new Date(value) : value;
				}
			}
		}

		const updatedUser = await tenantStore.updateUser(clientId, userId, {
			set: updates,
		});
		if (!updatedUser) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}
		if (updates.status !== undefined || updates.role !== undefined) {
			await clientSessionModel.deleteMany({
				clientId,
				userId: updatedUser._id,
			});
		}

		return res
			.status(200)
			.json(
				standardResponse(
					true,
					"User updated successfully",
					toAdminUser(updatedUser),
				),
			);
	} catch (error: unknown) {
		next(error);
	}
}

export async function addUser(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	tenantStore: TenantStore,
) {
	try {
		const { newUserData }: z.infer<typeof adminAddNewUserSchema> = req.body;
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		if (!newUserData) {
			return res
				.status(400)
				.json(standardResponse(false, "Missing required fields", null));
		}

		const { password, profile } = newUserData;
		const profileData = profile
			? {
					...(profile.firstName !== undefined
						? { firstName: profile.firstName }
						: {}),
					...(profile.lastName !== undefined
						? { lastName: profile.lastName }
						: {}),
					...(profile.avatarUrl !== undefined
						? { avatarUrl: profile.avatarUrl }
						: {}),
					...(profile.bio !== undefined ? { bio: profile.bio } : {}),
					...(profile.dateOfBirth !== undefined
						? { dateOfBirth: new Date(profile.dateOfBirth) }
						: {}),
					...(profile.phoneNumber !== undefined
						? { phoneNumber: profile.phoneNumber }
						: {}),
				}
			: undefined;
		const newUserCreated = await tenantStore.createUser(clientId, {
			email: newUserData.email,
			username: newUserData.username,
			passwordHash: await clientUserUtils.hashPassword(password),
			emailVerified: true,
			verifiedAt: new Date(),
			authProvider: "email",
			role: newUserData.role ?? "user",
			status: newUserData.status ?? "active",
			...(profileData ? { profile: profileData } : {}),
		});
		return res
			.status(201)
			.json(
				standardResponse(
					true,
					"User added successfully",
					toAdminUser(newUserCreated),
				),
			);
	} catch (error: unknown) {
		next(error);
	}
}

export async function setUserPassword(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	tenantStore: TenantStore,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { userId } = req.params;
		const { newPassword } = req.body as z.infer<
			typeof adminSetUserPasswordSchema
		>;
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		if (typeof userId !== "string" || !userId) {
			return res
				.status(400)
				.json(standardResponse(false, "User ID is required", null));
		}

		const user = await tenantStore.findById(clientId, userId, {
			includeSecrets: true,
		});
		if (!user) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}

		const matchesCurrentPassword =
			user.passwordHash !== undefined &&
			(await clientUserUtils.comparePassword(newPassword, user.passwordHash));
		const matchesPreviousPassword = await clientUserUtils.isPasswordReused(
			newPassword,
			user.lastPassword,
		);
		if (matchesCurrentPassword || matchesPreviousPassword) {
			return res
				.status(400)
				.json(
					standardResponse(
						false,
						"New password must differ from the current and previous password",
						null,
					),
				);
		}

		const passwordHash = await clientUserUtils.hashPassword(newPassword);
		const setFields: Record<string, unknown> = {
			passwordHash,
			lastPasswordChangedAt: new Date(),
			failedLoginAttempts: 0,
		};
		const unsetFields = ["accountLockedUntil", "lastFailedLoginAt"];
		if (user.passwordHash) {
			setFields.lastPassword = user.passwordHash;
		} else {
			unsetFields.push("lastPassword");
		}

		const updatedUser = await tenantStore.updateUser(
			clientId,
			user._id,
			{ set: setFields, unset: unsetFields },
			{ match: { passwordHash: user.passwordHash ?? null } },
		);
		if (!updatedUser) {
			return res
				.status(409)
				.json(
					standardResponse(
						false,
						"User password changed concurrently; retry the request",
						null,
					),
				);
		}
		await clientSessionModel.deleteMany({
			clientId,
			userId: user._id,
		});

		return res
			.status(200)
			.json(
				standardResponse(
					true,
					"User password updated successfully",
					toAdminUser(updatedUser),
				),
			);
	} catch (error: unknown) {
		next(error);
	}
}

export async function deleteUser(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	tenantStore: TenantStore,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { userId } = req.params;
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		if (typeof userId !== "string" || !userId) {
			return res
				.status(400)
				.json(standardResponse(false, "Missing required data", null));
		}

		const deletedUser = await tenantStore.updateUser(clientId, userId, {
			set: {
				...clientUserUtils.buildSoftDeletePatch().$set,
				lastActiveAt: new Date(),
			},
		});
		if (!deletedUser) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}
		await clientSessionModel.deleteMany({
			clientId,
			userId: deletedUser._id,
		});

		return res
			.status(200)
			.json(
				standardResponse(
					true,
					`User scheduled for deletion. Recovery window is ${AUTH_CONSTANTS.SOFT_DELETE_GRACE_PERIOD_DAYS} days.`,
					toAdminUser(deletedUser),
				),
			);
	} catch (error: unknown) {
		next(error);
	}
}

export async function blackListOrBlockUser(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	tenantStore: TenantStore,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { userId } = req.params;
		const { blackListReason } = req.body as {
			blackListReason?: string;
		};
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		if (typeof userId !== "string" || !userId) {
			return res
				.status(400)
				.json(standardResponse(false, "Missing required data", null));
		}

		const blackListedUser = await tenantStore.updateUser(clientId, userId, {
			set: {
				isDeleted: true,
				status: "blacklisted",
				blackListReason: blackListReason || "No reason provided",
				blackListedAt: new Date(),
				lastActiveAt: new Date(),
			},
		});
		if (!blackListedUser) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}
		await clientSessionModel.deleteMany({
			clientId,
			userId: blackListedUser._id,
		});

		return res
			.status(200)
			.json(
				standardResponse(
					true,
					"User blacklisted successfully",
					toAdminUser(blackListedUser),
				),
			);
	} catch (error: unknown) {
		next(error);
	}
}

export async function unBlackListUser(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	tenantStore: TenantStore,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { userId } = req.params;
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		if (typeof userId !== "string" || !userId) {
			return res
				.status(400)
				.json(standardResponse(false, "Missing required data", null));
		}

		const unBlacklistedUser = await tenantStore.updateUser(
			clientId,
			userId,
			{
				set: {
					isDeleted: false,
					status: "active",
					blackListReason: null,
					blackListedAt: null,
					lastActiveAt: new Date(),
				},
			},
			{ match: { status: "blacklisted" } },
		);
		if (!unBlacklistedUser) {
			return res
				.status(404)
				.json(
					standardResponse(false, "User not found or not blacklisted", null),
				);
		}
		await clientSessionModel.deleteMany({
			clientId,
			userId: unBlacklistedUser._id,
		});

		return res
			.status(200)
			.json(
				standardResponse(
					true,
					"User unblacklisted successfully",
					toAdminUser(unBlacklistedUser),
				),
			);
	} catch (error: unknown) {
		next(error);
	}
}
