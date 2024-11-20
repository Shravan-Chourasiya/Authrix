import type { Request, Response, NextFunction } from "express";
import { uploadToCloudinary } from "../services/cloudinary.service.js";
import { handleAvatarUpload } from "../services/multer.service.js";
import { validateImageFile } from "../utils/imageType.utils.js";

export interface RequestWithFileUrl extends Request {
	fileUrl?: string;
	userID?: string; // Added by accessTokenHandler
}

export const fileUploadMiddleware = async (
	req: RequestWithFileUrl,
	res: Response,
	next: NextFunction,
) => {
	try {
		const rawContentType = req.headers["content-type"];
		const contentType: string = Array.isArray(rawContentType)
			? rawContentType.join(",")
			: (rawContentType ?? "");

		if (!contentType.includes("multipart/form-data")) {
			// Non-multipart: pass through as-is (JSON profile update without file)
			return next();
		}

		let fileUrl: string | undefined;
		try {
			const file = await handleAvatarUpload(req);

			// Validate actual file type from magic bytes (not client MIME type)
			validateImageFile(file);

			// Upload with userId as public_id so new avatar replaces old one
			fileUrl = await uploadToCloudinary(file, req.userID, "avatars");
		} catch (fileError) {
			if (
				fileError instanceof Error &&
				!fileError.message.includes("No avatar file uploaded")
			) {
				throw fileError;
			}
		}

		const { firstName, lastName, bio, country, city } = req.body;
		req.body = {
			newValue: {
				...(firstName && { firstName }),
				...(lastName && { lastName }),
				...(bio && { bio }),
				...(fileUrl && { avatarUrl: fileUrl }),
				...(country && { country }),
				...(city && { city }),
			},
		};

		next();
	} catch (error) {
		next(error);
	}
};
