/**
 * Detect image type from file buffer magic bytes.
 * Never trust client-supplied MIME type or file extension.
 */

type ImageType = "png" | "jpeg" | "gif" | "webp" | null;

/**
 * Detect actual image format by reading magic bytes (file signature).
 * Returns null if the buffer doesn't match any supported image type.
 * 
 * Supported formats:
 * - PNG: 89 50 4E 47 0D 0A 1A 0A
 * - JPEG: FF D8 FF
 * - GIF: 47 49 46 38 (GIF8)
 * - WebP: 52 49 46 46 ... 57 45 42 50 (RIFF...WEBP)
 */
export function detectImageType(buffer: Buffer): ImageType {
	if (!buffer || buffer.length < 12) {
		return null;
	}

	// PNG: 89 50 4E 47 0D 0A 1A 0A
	if (
		buffer[0] === 0x89 &&
		buffer[1] === 0x50 &&
		buffer[2] === 0x4e &&
		buffer[3] === 0x47 &&
		buffer[4] === 0x0d &&
		buffer[5] === 0x0a &&
		buffer[6] === 0x1a &&
		buffer[7] === 0x0a
	) {
		return "png";
	}

	// JPEG: FF D8 FF
	if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
		return "jpeg";
	}

	// GIF: 47 49 46 38 (GIF8)
	if (
		buffer[0] === 0x47 &&
		buffer[1] === 0x49 &&
		buffer[2] === 0x46 &&
		buffer[3] === 0x38
	) {
		return "gif";
	}

	// WebP: RIFF at offset 0, WEBP at offset 8
	if (
		buffer[0] === 0x52 &&
		buffer[1] === 0x49 &&
		buffer[2] === 0x46 &&
		buffer[3] === 0x46 &&
		buffer[8] === 0x57 &&
		buffer[9] === 0x45 &&
		buffer[10] === 0x42 &&
		buffer[11] === 0x50
	) {
		return "webp";
	}

	return null;
}

/**
 * Validate that a file is a safe image format.
 * Throws if the file is not a supported image type.
 */
export function validateImageFile(file: Express.Multer.File): void {
	const detectedType = detectImageType(file.buffer);

	if (!detectedType) {
		throw new Error(
			"Unsupported image type. Only PNG, JPEG, GIF, and WebP are allowed.",
		);
	}

	// Optional: also check file size (redundant with multer limits, but explicit)
	const maxSize = 5 * 1024 * 1024; // 5 MB
	if (file.buffer.length > maxSize) {
		throw new Error(`Image exceeds maximum size of ${maxSize / (1024 * 1024)} MB`);
	}
}
