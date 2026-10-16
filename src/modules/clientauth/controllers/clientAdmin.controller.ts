import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import z from "zod";
import { standardResponse } from "../../../utils/apiResponse.utils.js";
import {
	adminAddNewUserSchema,
	adminFilteredUserListQuerySchema,
	adminModifyUserSchema,
	adminSetUserPasswordSchema,
	adminUserListQuerySchema,
} from "../../../libs/zod/clientAdmin.zodschema.js";
import type { ClientUser, ClientUserStaticMethods } from "../types/userMongo.type.js";
import type { ClientSessionStaticMethods } from "../types/clientSession.type.js";
import { resolveClientId } from "../utils/clientAdminController.utils.js";
import { clientUserUtils } from "../utils/clientUserUtils.js";
import { AUTH_CONSTANTS } from "../../../constants.js";

type RequestWithApiOwner = Request & { apiOwnerId?: string };

const ADMIN_USER_PROJECTION =
	"clientId email username emailVerified authProvider role status profile createdAt updatedAt";

async function getPaginatedUsers(
	clientUserModel: ClientUserStaticMethods,
	clientId: string,
	limit: number,
	cursor?: string,
	status?: ClientUser["status"],
) {
	const filter = {
		clientId,
		...(cursor
			? { _id: { $gt: new mongoose.Types.ObjectId(cursor) } }
			: {}),
		...(status ? { status } : {}),
	};

	const results = await clientUserModel
		.find(filter)
		.select(ADMIN_USER_PROJECTION)
		.sort({ _id: 1 })
		.limit(limit + 1)
		.lean();
	const hasMore = results.length > limit;
	const items = hasMore ? results.slice(0, limit) : results;
	const lastItem = items[items.length - 1];

	return {
		items,
		nextCursor: hasMore && lastItem ? String(lastItem._id) : null,
	};
}

export async function getAllUsersList(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	clientUserModel: ClientUserStaticMethods,
) {
	try {
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		const parsedQuery = adminUserListQuerySchema.safeParse(req.query);
		if (!parsedQuery.success) {
			return res.status(400).json(
				standardResponse(
					false,
					"Invalid pagination query",
					parsedQuery.error.issues,
				),
			);
		}

		const { limit, cursor } = parsedQuery.data;
		const page = await getPaginatedUsers(
			clientUserModel,
			clientId,
			limit,
			cursor,
		);
		return res
			.status(200)
			.json(standardResponse(true, "Users fetched successfully", page));
	} catch (error: unknown) {
		next(error);
	}
}

export async function getFilteredUsersList(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	clientUserModel: ClientUserStaticMethods,
) {
	try {
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		const parsedQuery = adminFilteredUserListQuerySchema.safeParse(req.query);
		if (!parsedQuery.success) {
			return res.status(400).json(
				standardResponse(
					false,
					"Invalid user filter or pagination query",
					parsedQuery.error.issues,
				),
			);
		}

		const { status, limit, cursor } = parsedQuery.data;
		const page = await getPaginatedUsers(
			clientUserModel,
			clientId,
			limit,
			cursor,
			status,
		);
		return res
			.status(200)
			.json(standardResponse(true, "Users fetched successfully", page));
	} catch (error: unknown) {
		next(error);
	}
}

export async function modifyUser(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	clientUserModel: ClientUserStaticMethods,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { userId } = req.params;
		const { userNewData }: z.infer<typeof adminModifyUserSchema> = req.body;
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		if (!userId || !userNewData) {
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
				if (value !== undefined) updates[`profile.${field}`] = value;
			}
		}

		const updatedUser = await clientUserModel
			.findOneAndUpdate(
				{ clientId, _id: userId },
				{ $set: updates },
				{ new: true, runValidators: true },
			)
			.select(ADMIN_USER_PROJECTION);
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
			.json(standardResponse(true, "User updated successfully", updatedUser));
	} catch (error: unknown) {
		next(error);
	}
}

export async function addUser(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	clientUserModel: ClientUserStaticMethods,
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
		const newUserCreated = await clientUserModel.create({
			clientId,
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
		const safeUser = {
			_id: newUserCreated._id,
			clientId: newUserCreated.clientId,
			email: newUserCreated.email,
			username: newUserCreated.username,
			emailVerified: newUserCreated.emailVerified,
			authProvider: newUserCreated.authProvider,
			role: newUserCreated.role,
			status: newUserCreated.status,
			profile: newUserCreated.profile,
			createdAt: newUserCreated.createdAt,
			updatedAt: newUserCreated.updatedAt,
		};

		return res
			.status(201)
			.json(standardResponse(true, "User added successfully", safeUser));
	} catch (error: unknown) {
		next(error);
	}
}

export async function setUserPassword(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	clientUserModel: ClientUserStaticMethods,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { userId } = req.params;
		const { newPassword } = req.body as z.infer<
			typeof adminSetUserPasswordSchema
		>;
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		if (!userId) {
			return res
				.status(400)
				.json(standardResponse(false, "User ID is required", null));
		}

		const user = await clientUserModel
			.findOne({ clientId, _id: userId })
			.select("+passwordHash +lastPassword");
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
			return res.status(400).json(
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
		const unsetFields: Record<string, string> = {
			accountLockedUntil: "",
			lastFailedLoginAt: "",
		};
		if (user.passwordHash) {
			setFields.lastPassword = user.passwordHash;
		} else {
			unsetFields.lastPassword = "";
		}
		const currentPasswordFilter = user.passwordHash
			? { passwordHash: user.passwordHash }
			: { passwordHash: { $exists: false } };

		const updatedUser = await clientUserModel
			.findOneAndUpdate(
				{ clientId, _id: user._id, ...currentPasswordFilter },
				{ $set: setFields, $unset: unsetFields },
				{ new: true, runValidators: true },
			)
			.select(ADMIN_USER_PROJECTION);
		if (!updatedUser) {
			return res.status(409).json(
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

		return res.status(200).json(
			standardResponse(true, "User password updated successfully", updatedUser),
		);
	} catch (error: unknown) {
		next(error);
	}
}

export async function deleteUser(
	req: RequestWithApiOwner,
	res: Response,
	next: NextFunction,
	clientUserModel: ClientUserStaticMethods,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { userId } = req.params;
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		if (!userId) {
			return res
				.status(400)
				.json(standardResponse(false, "Missing required data", null));
		}

		const deletedUser = await clientUserModel
			.findOneAndUpdate(
				{ clientId, _id: userId },
				{
					...clientUserUtils.buildSoftDeletePatch().$set,
					lastActiveAt: new Date(),
				},
				{ new: true, runValidators: true },
			)
			.select(ADMIN_USER_PROJECTION);
		if (!deletedUser) {
			return res
				.status(404)
				.json(standardResponse(false, "User not found", null));
		}
		await clientSessionModel.deleteMany({
			clientId,
			userId: deletedUser._id,
		});

		return res.status(200).json(
			standardResponse(
				true,
				`User scheduled for deletion. Recovery window is ${AUTH_CONSTANTS.SOFT_DELETE_GRACE_PERIOD_DAYS} days.`,
				deletedUser,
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
	clientUserModel: ClientUserStaticMethods,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { userId } = req.params;
		const { blackListReason } = req.body as {
			blackListReason?: string;
		};
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		if (!userId) {
			return res
				.status(400)
				.json(standardResponse(false, "Missing required data", null));
		}

		const blackListedUser = await clientUserModel
			.findOneAndUpdate(
				{ clientId, _id: userId },
				{
					isDeleted: true,
					status: "blacklisted",
					blackListReason: blackListReason || "No reason provided",
					blackListedAt: new Date(),
					lastActiveAt: new Date(),
				},
				{ new: true, runValidators: true },
			)
			.select(ADMIN_USER_PROJECTION);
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
					blackListedUser,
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
	clientUserModel: ClientUserStaticMethods,
	clientSessionModel: ClientSessionStaticMethods,
) {
	try {
		const { userId } = req.params;
		const clientId = resolveClientId(req, res);
		if (!clientId) return;
		if (!userId) {
			return res
				.status(400)
				.json(standardResponse(false, "Missing required data", null));
		}

		const unBlacklistedUser = await clientUserModel
			.findOneAndUpdate(
				{ clientId, _id: userId, status: "blacklisted" },
				{
					isDeleted: false,
					status: "active",
					blackListReason: null,
					blackListedAt: null,
					lastActiveAt: new Date(),
				},
				{ new: true, runValidators: true },
			)
			.select(ADMIN_USER_PROJECTION);
		if (!unBlacklistedUser) {
			return res.status(404).json(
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
					unBlacklistedUser,
				),
			);
	} catch (error: unknown) {
		next(error);
	}
}
