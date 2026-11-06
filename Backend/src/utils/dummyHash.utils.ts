import bcrypt from "bcryptjs";
import { AUTH_CONSTANTS } from "../constants.js";

/**
 * A real bcrypt hash of a fixed password, computed once at module load.
 * Used as a fallback for constant-time comparison when no user is found,
 * preventing email enumeration via response timing.
 * Length is exactly 60 characters (bcrypt output), so bcrypt.compare
 * does not reject it instantly.
 */
export const DUMMY_PASSWORD_HASH: string = bcrypt.hashSync(
	"authrix-dummy-password",
	AUTH_CONSTANTS.BCRYPT_SALT_ROUNDS,
);
