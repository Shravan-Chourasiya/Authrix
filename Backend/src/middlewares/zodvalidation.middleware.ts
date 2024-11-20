import type { Request, Response, NextFunction } from "express";
import { type ZodSchema, ZodError } from "zod";

/**
 * Zod validation middleware.
 * BE-M3: Replaces req.body with parsed data to strip unknown keys and prevent mass assignment.
 */
export const ZodValidatorMiddleware = (schema: ZodSchema) => {
	return (req: Request, res: Response, next: NextFunction) => {
		try {
			// BE-M3: Assign parsed result back to req.body
			// This strips unknown keys from non-strict schemas and enforces strict schemas
			req.body = schema.parse(req.body);
			next();
		} catch (error) {
			if (error instanceof ZodError) {
				return res.status(400).json({
					message: "Validation failed",
					errors: error.issues.map((err) => ({
						field: err.path.join("."),
						message: err.message,
					})),
				});
			}
			next(error);
		}
	};
};
