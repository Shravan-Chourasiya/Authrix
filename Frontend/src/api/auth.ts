/**
 * Typed API client for authentication endpoints.
 * All requests go through the configured apiInstance (handles CSRF, refresh, etc.).
 */
import { apiInstance } from "@/lib/axiosInstance";
import { API_ENDPOINTS, AUTH_OTP_PURPOSES } from "@/constants";

// ── Type Definitions ──────────────────────────────────────────────────────────

export interface User {
	username: string;
	email: string;
	status: "pending" | "active" | "suspended" | "deleted";
	role: string[];
	profile?: {
		firstName?: string;
		lastName?: string;
		bio?: string;
		country?: string;
		city?: string;
		avatarUrl?: string;
	};
	phone?: string;
}

export interface ApiResponse<T = unknown> {
	success: boolean;
	message: string;
	data?: T;
}

export interface LoginResponse {
	twoFARequired?: boolean;
	username?: string;
	email?: string;
	status?: string;
	role?: string[];
	profile?: User["profile"];
}

export interface IsUserResponse {
	isUser: boolean;
	user: User | null;
}

export interface TwoFAEnableResponse {
	qrCodeUrl: string;
	secret: string;
}

export interface BackupCodesResponse {
	backupCodes: string[];
}

// ── API Functions ─────────────────────────────────────────────────────────────

/**
 * Register a new user account. Sends OTP to email for verification.
 */
export async function register(data: {
	username: string;
	email: string;
	password: string;
}): Promise<ApiResponse> {
	const res = await apiInstance.post<ApiResponse>(
		API_ENDPOINTS.AUTH.REGISTER,
		data,
	);
	return res.data;
}

/**
 * Verify email with OTP during registration.
 * Now requires the password to be set at verification time (AUTH-M8).
 */
export async function verifyEmail(data: {
	email: string;
	otp: string;
	password: string;
}): Promise<ApiResponse> {
	const res = await apiInstance.post<ApiResponse>(
		API_ENDPOINTS.AUTH.VERIFY_OTP,
		data,
		{ params: { purpose: AUTH_OTP_PURPOSES.VERIFY_EMAIL_REGISTER } },
	);
	return res.data;
}

/**
 * Verify OTP for forgot password flow.
 * Returns a single-use resetToken to be used with resetPassword().
 */
export async function verifyForgotPasswordOtp(data: {
	email: string;
	otp: string;
}): Promise<ApiResponse<{ resetToken: string }>> {
	const res = await apiInstance.post<ApiResponse<{ resetToken: string }>>(
		API_ENDPOINTS.AUTH.VERIFY_OTP,
		data,
		{ params: { purpose: AUTH_OTP_PURPOSES.FORGOT_PASSWORD } },
	);
	return res.data;
}

/**
 * Resend OTP for email verification.
 */
export async function resendOtp(data: {
	email: string;
	purpose?: string;
}): Promise<ApiResponse> {
	const res = await apiInstance.post<ApiResponse>(
		API_ENDPOINTS.AUTH.RESEND_OTP,
		{ email: data.email },
		{
			params: {
				purpose: data.purpose || AUTH_OTP_PURPOSES.VERIFY_EMAIL_REGISTER,
			},
		},
	);
	return res.data;
}

/**
 * Login with email and password.
 * Returns twoFARequired: true if 2FA is enabled (proceed to verify2FA).
 * Returns user data if login succeeds without 2FA.
 */
export async function login(data: {
	email: string;
	password: string;
}): Promise<ApiResponse<LoginResponse>> {
	const res = await apiInstance.post<ApiResponse<LoginResponse>>(
		API_ENDPOINTS.AUTH.LOGIN,
		data,
	);
	return res.data;
}

/**
 * Verify 2FA TOTP code during login.
 */
export async function verify2FA(data: {
	totp: string;
}): Promise<ApiResponse<LoginResponse>> {
	const res = await apiInstance.post<ApiResponse<LoginResponse>>(
		API_ENDPOINTS.AUTH.TWO_FA_VERIFY,
		data,
	);
	return res.data;
}

/**
 * Logout and revoke the current session.
 */
export async function logout(): Promise<ApiResponse> {
	const res = await apiInstance.post<ApiResponse>(API_ENDPOINTS.AUTH.LOGOUT);
	return res.data;
}

/**
 * Request password reset email (forgot password flow).
 */
export async function forgotPassword(data: {
	email: string;
}): Promise<ApiResponse> {
	const res = await apiInstance.post<ApiResponse>(
		API_ENDPOINTS.AUTH.FORGOT_PASSWORD,
		data,
	);
	return res.data;
}

/**
 * Reset password using the token from email.
 */
export async function resetPassword(data: {
	resetToken: string;
	newPassword: string;
}): Promise<ApiResponse> {
	const res = await apiInstance.post<ApiResponse>(
		API_ENDPOINTS.AUTH.RESET_PASSWORD,
		data,
	);
	return res.data;
}

/**
 * Get current user info and CSRF token (if session is active).
 */
export async function me(): Promise<ApiResponse<IsUserResponse>> {
	const res = await apiInstance.get<ApiResponse<IsUserResponse>>(
		API_ENDPOINTS.USER.IS_USER,
	);
	return res.data;
}

/**
 * Check if a username is available.
 */
export async function checkUsername(username: string): Promise<ApiResponse> {
	const res = await apiInstance.get<ApiResponse>(
		API_ENDPOINTS.AUTH.CHECK_USERNAME,
		{ params: { username } },
	);
	return res.data;
}

/**
 * Update account field (username, email, password).
 */
export async function updateAccount(data: {
	fieldToUpdate: "username" | "email" | "password";
	newValue: string;
	password: string;
}): Promise<ApiResponse> {
	const res = await apiInstance.patch<ApiResponse>(
		API_ENDPOINTS.AUTH.ACCOUNT,
		data,
	);
	return res.data;
}

/**
 * Update user profile (name, bio, location, avatar).
 */
export async function updateProfile(data: FormData): Promise<ApiResponse> {
	const res = await apiInstance.patch<ApiResponse>(
		API_ENDPOINTS.AUTH.PROFILE_UPDATE,
		data,
		{ headers: { "Content-Type": "multipart/form-data" } },
	);
	return res.data;
}

/**
 * Enable 2FA for the account (returns QR code and secret).
 */
export async function enable2FA(): Promise<ApiResponse<TwoFAEnableResponse>> {
	const res = await apiInstance.post<ApiResponse<TwoFAEnableResponse>>(
		API_ENDPOINTS.AUTH.TWO_FA_ENABLE,
	);
	return res.data;
}

/**
 * Confirm 2FA setup by verifying a TOTP code.
 */
export async function confirm2FA(data: {
	totp: string;
}): Promise<ApiResponse<BackupCodesResponse>> {
	const res = await apiInstance.post<ApiResponse<BackupCodesResponse>>(
		API_ENDPOINTS.AUTH.TWO_FA_CONFIRM,
		data,
	);
	return res.data;
}

/**
 * Disable 2FA (requires password).
 */
export async function disable2FA(data: {
	password: string;
}): Promise<ApiResponse> {
	const res = await apiInstance.post<ApiResponse>(
		API_ENDPOINTS.AUTH.TWO_FA_DISABLE,
		data,
	);
	return res.data;
}

/**
 * Regenerate 2FA backup codes.
 */
export async function regenerateBackupCodes(): Promise<
	ApiResponse<BackupCodesResponse>
> {
	const res = await apiInstance.post<ApiResponse<BackupCodesResponse>>(
		API_ENDPOINTS.AUTH.TWO_FA_CONFIRM, // Reuse confirm endpoint for regeneration
	);
	return res.data;
}

/**
 * Set phone number (sends verification OTP).
 */
export async function setPhone(data: {
	phoneNumber: string;
}): Promise<ApiResponse> {
	const res = await apiInstance.post<ApiResponse>(
		API_ENDPOINTS.AUTH.PHONE_SET,
		data,
	);
	return res.data;
}

/**
 * Verify phone number with OTP.
 */
export async function verifyPhone(data: {
	phoneNumber: string;
	otp: string;
}): Promise<ApiResponse> {
	const res = await apiInstance.post<ApiResponse>(
		API_ENDPOINTS.AUTH.PHONE_VERIFY,
		data,
	);
	return res.data;
}

/**
 * Delete account (soft delete with recovery period).
 */
export async function deleteAccount(data: {
	email: string;
	password: string;
}): Promise<ApiResponse> {
	const res = await apiInstance.delete<ApiResponse>(
		API_ENDPOINTS.AUTH.ACCOUNT,
		{ data },
	);
	return res.data;
}

/**
 * Recover deleted account within grace period.
 */
export async function recoverAccount(data: {
	email: string;
	password: string;
}): Promise<ApiResponse> {
	const res = await apiInstance.patch<ApiResponse>(
		API_ENDPOINTS.AUTH.ACCOUNT_RECOVER,
		data,
	);
	return res.data;
}

/**
 * Helper to extract error message from API error response.
 */
export function getErrorMessage(
	error: unknown,
	fallback = "An error occurred",
): string {
	const e = error as {
		response?: { data?: { message?: string; error?: string } };
	};
	return e?.response?.data?.message ?? e?.response?.data?.error ?? fallback;
}
