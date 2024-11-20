import multer from "multer";
import type { Request, Response } from "express";
import { FILE_UPLOAD_CONSTANTS } from "../constants.js";

// Use memory storage (no disk writes)
const storage = multer.memoryStorage();

// Create Multer instance - no fileFilter here, we validate magic bytes after upload
const upload = multer({
	storage,
	limits: { fileSize: FILE_UPLOAD_CONSTANTS.MAX_FILE_SIZE },
});

// Function that returns the file object
export function handleAvatarUpload(req: Request): Promise<Express.Multer.File> {
	return new Promise((resolve, reject) => {
		const middleware = upload.single(FILE_UPLOAD_CONSTANTS.AVATAR_FIELD_NAME);

		middleware(req, {} as Response, (err: unknown) => {
			if (err) {
				return reject(err);
			}
			if (!req.file) {
				return reject(new Error("No avatar file uploaded"));
			}
			resolve(req.file);
		});
	});
}
