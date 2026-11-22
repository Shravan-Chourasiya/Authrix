import { create } from "zustand";
import type {
	AuthStore,
	LoginResult,
	PlanStore,
} from "@/lib/zustandStore.type";
import type { AuthUser } from "@/types";
import { apiInstance, setCsrfToken } from "@/lib/axiosInstance";
import { API_ENDPOINTS, DICEBEAR_AVATAR_API } from "@/constants";

/** Extracts the server's error message from either response envelope. */
const errorMessage = (err: unknown, fallback: string): string => {
	const e = err as { response?: { data?: { message?: string; error?: string } } };
	return e?.response?.data?.message ?? e?.response?.data?.error ?? fallback;
};

export const authStore = create<AuthStore>((set, get) => ({
	isAuthenticated: false,
	isLoading: false,
	user: null,

	setLoading: (loading) => set({ isLoading: loading }),
	setUser: (user) => set({ user }),
	setAuthenticated: (authenticated) => set({ isAuthenticated: authenticated }),

	getAvatarUrl: () => {
		const user = get().user;
		const explicit = user?.profile?.avatarUrl;
		if (explicit && explicit.trim() !== "") return explicit;
		return `${DICEBEAR_AVATAR_API}?seed=${encodeURIComponent(user?.username ?? "authrix")}`;
	},

	login: async (email, password): Promise<LoginResult> => {
		set({ isLoading: true });
		try {
			const res = await apiInstance.post(API_ENDPOINTS.AUTH.LOGIN, {
				email,
				password,
			});
			// 2FA-enabled accounts return { twoFARequired: true } and no session yet.
			if (res.data?.twoFARequired) {
				set({ isLoading: false, isAuthenticated: false, user: null });
				return { twoFARequired: true };
			}
			// On success the backend returns a flat data object:
			// { username, profile, status, role } — not { user: {...} }.
			const data = res.data?.data ?? {};
			set({
				isAuthenticated: true,
				user: {
					username: data.username,
					email,
					status: data.status,
					role: Array.isArray(data.role) ? data.role : [],
					profile: data.profile,
				},
				isLoading: false,
			});
			return { twoFARequired: false };
		} catch (err) {
			set({ isLoading: false, isAuthenticated: false, user: null });
			throw new Error(errorMessage(err, "Unable to sign in. Please try again."));
		}
	},

	logout: async () => {
		try {
			await apiInstance.post(API_ENDPOINTS.AUTH.LOGOUT);
		} finally {
			setCsrfToken(null);
			set({ isAuthenticated: false, user: null });
		}
	},

	refreshUser: async () => {
		const res = await apiInstance.get(API_ENDPOINTS.USER.IS_USER);
		set({ user: (res.data?.data?.user ?? null) as AuthUser | null });
	},

	checkAuth: async () => {
		set({ isLoading: true });
		try {
			const res = await apiInstance.get(API_ENDPOINTS.USER.IS_USER);
			const payload = res.data?.data ?? {};
			set({
				isAuthenticated: payload.isUser === true,
				user: (payload.user ?? null) as AuthUser | null,
			});
		} catch {
			set({ isAuthenticated: false, user: null });
		} finally {
			set({ isLoading: false });
		}
	},
}));

export const planStore = create<PlanStore>((set) => ({
	selectedPlan: null,
	setSelectedPlan: (plan) => set({ selectedPlan: plan }),
	clearSelectedPlan: () => set({ selectedPlan: null }),
}));
