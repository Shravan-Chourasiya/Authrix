import {
	v2 as cloudinary,
	type UploadApiResponse,
	type UploadApiErrorResponse,
} from "cloudinary";
import { config } from "../configs/app.config.js";

export const v2Config = cloudinary.config({
	cloudinary_url: config.CLOUDINARY_URL,
});

/**
 * Upload file to Cloudinary with security options.
 *
 * @param file - Multer file object
 * @param userId - User ID for unique public_id (overwrites previous avatar)
 * @param folder - Cloudinary folder (default: "avatars")
 * @returns Secure URL of uploaded file
 */
export async function uploadToCloudinary(
	file: Express.Multer.File,
	userId?: string,
	folder: string = "avatars",
): Promise<string> {
	return new Promise((resolve, reject) => {
		const uploadOptions: Record<string, unknown> = {
			folder,
			resource_type: "image",
			allowed_formats: ["png", "jpg", "jpeg", "gif", "webp"],
		};

		// Use userId as public_id so new uploads replace old ones
		if (userId) {
			uploadOptions.public_id = userId;
			uploadOptions.overwrite = true;
		}

		const stream = cloudinary.uploader.upload_stream(
			uploadOptions,
			(
				error: UploadApiErrorResponse | undefined,
				result: UploadApiResponse | undefined,
			) => {
				if (error) {
					return reject(error);
				}
				if (!result) {
					return reject(new Error("No result from Cloudinary"));
				}
				resolve(result.secure_url);
			},
		);

		stream.end(file.buffer);
	});
}
