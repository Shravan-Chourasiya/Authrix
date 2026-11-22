import type { AuthUser } from "@/types";

export type { AuthUser };

export type LoginResult = {
	/** True when the account has 2FA enabled and an OTP step is required. */
	twoFARequired: boolean;
};

export type AuthStore = {
	isAuthenticated: boolean;
	user: AuthUser | null;
	isLoading: boolean;
	/**
	 * Signs in with email + password. Resolves with { twoFARequired } — when true
	 * the caller must complete the 2FA step before the session is usable.
	 * Rejects with the server message on failure.
	 */
	login: (email: string, password: string) => Promise<LoginResult>;
	logout: () => Promise<void>;
	refreshUser: () => Promise<void>;
	checkAuth: () => Promise<void>;
	setLoading: (loading: boolean) => void;
	setUser: (user: AuthUser | null) => void;
	setAuthenticated: (authenticated: boolean) => void;
	getAvatarUrl: () => string;
};

export interface PlanFeatures {
	name: string;
	price: number;
	features: string[];
}

export interface PlanStore {
	selectedPlan: PlanFeatures | null;
	setSelectedPlan: (plan: PlanFeatures) => void;
	clearSelectedPlan: () => void;
}
