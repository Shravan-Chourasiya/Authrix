import * as z from "zod";

// BE-M2: Contact form schema with length limits and strict validation
export const contactUsSchema = z
	.object({
		name: z
			.string()
			.min(1, "Name is required")
			.max(100, "Name must not exceed 100 characters"),
		email: z
			.string()
			.email("Invalid email address")
			.max(254, "Email must not exceed 254 characters"),
		message: z
			.string()
			.min(1, "Message is required")
			.max(2000, "Message must not exceed 2000 characters"),
	})
	.strict(); // Reject unknown keys
