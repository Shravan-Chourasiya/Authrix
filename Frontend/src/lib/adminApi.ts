import { apiInstance } from "@/lib/axiosInstance"
import { API_ENDPOINTS } from "@/constants"

/**
 * Site-admin API helpers.
 *
 * Every route here sits behind `strictAuthHandler` + `resolveAdminUser` on the
 * backend, so a non-admin receives 403 regardless of what the SPA renders.
 * Response envelope is `{ success, message, data }` throughout.
 */

export interface AdminUserDoc {
  _id: string
  username: string
  email: string
  status: string
  role: string[]
  isVerified?: boolean
  isDeleted?: boolean
  isBlackListed?: boolean
  subscriptionType?: "Free" | "Basic" | "Pro"
  subscriptionExpiryDate?: string
  apiKeyCount?: number
  createdAt: string
  updatedAt?: string
  profile?: { firstName?: string; lastName?: string; avatarUrl?: string }
  phone?: string
}

export interface AdminApiKeyDoc {
  _id: string
  userId: string
  name: string
  description?: string
  keyPrefix: string
  keyHint: string
  scopes: string[]
  keyStatus: "active" | "revoked" | "expired" | "blacklisted"
  environment: "production" | "development" | "test"
  isBlacklisted?: boolean
  allowedIPs?: string[]
  usageCount?: number
  lastUsedAt?: string
  expiresAt?: string
  createdAt: string
}

export interface AdminSubscriptionDoc {
  _id: string
  userId: string
  subscriptionType: "Free" | "Basic" | "Pro"
  subscriptionStatus: "Active" | "Expired" | "Cancelled" | "Suspended" | "Pending"
  subscriptionAmount: number
  subscriptionEndDate: string
  autoRenew: boolean
  paymentStatus?: string
  lastSubscribedAt?: string
  createdAt?: string
}

export interface AdminAuditEventDoc {
  _id: string
  timestamp: string
  route?: string
  method?: string
  httpStatusCode?: number
  actorId?: string
  actorEmail?: string
  error?: string
  ip?: string
  userAgent?: string
}

export interface AdminSecurityEventDoc {
  _id: string
  timestamp: string
  route?: string
  method?: string
  httpStatusCode?: number
  error?: string
  ip?: string
  userAgent?: string
}

/** Unwraps the standard envelope, throwing the server's message on failure. */
export const unwrap = <T,>(res: { data?: { data?: unknown; message?: string } }): T => {
  return (res.data?.data ?? null) as T
}

export const serverMessage = (err: unknown, fallback: string): string => {
  const e = err as { response?: { data?: { message?: string } } }
  return e?.response?.data?.message ?? fallback
}

// --- Users -----------------------------------------------------------------

export const listUsers = async (): Promise<AdminUserDoc[]> => {
  const res = await apiInstance.get(API_ENDPOINTS.SITE_ADMIN.USERS)
  const data = unwrap<AdminUserDoc[]>(res)
  return Array.isArray(data) ? data : []
}

export const filterUsers = async (params: {
  role?: string
  status?: string
  subscriptionType?: string
  search?: string
}): Promise<AdminUserDoc[]> => {
  const res = await apiInstance.get(API_ENDPOINTS.SITE_ADMIN.USER_FILTER, { params })
  const data = unwrap<AdminUserDoc[]>(res)
  return Array.isArray(data) ? data : []
}

export const getUserById = async (userId: string): Promise<AdminUserDoc | null> => {
  const res = await apiInstance.get(API_ENDPOINTS.SITE_ADMIN.user(userId))
  return unwrap<AdminUserDoc>(res)
}

export const modifyUser = async (userId: string, updates: Record<string, unknown>) => {
  const res = await apiInstance.patch(API_ENDPOINTS.SITE_ADMIN.MODIFY_USER, {
    userId,
    updates,
  })
  return unwrap<AdminUserDoc>(res)
}

export const assignRole = async (userId: string, role: string[], action = "add") => {
  const res = await apiInstance.patch(API_ENDPOINTS.SITE_ADMIN.ASSIGN_ROLE, {
    userId,
    role,
    action,
  })
  return unwrap<AdminUserDoc>(res)
}

export const forcePasswordReset = async (userId: string) => {
  await apiInstance.patch(API_ENDPOINTS.SITE_ADMIN.FORCE_PASSWORD_RESET, { userId })
}

export const restoreUser = async (userId: string) => {
  const res = await apiInstance.patch(API_ENDPOINTS.SITE_ADMIN.restoreUser(userId))
  return unwrap<AdminUserDoc>(res)
}

// --- Keys (per user) -------------------------------------------------------

export const listUserApiKeys = async (userId: string): Promise<AdminApiKeyDoc[]> => {
  const res = await apiInstance.get(API_ENDPOINTS.SITE_ADMIN.userApiKeys(userId))
  const data = unwrap<AdminApiKeyDoc[]>(res)
  return Array.isArray(data) ? data : []
}

export const revokeApiKey = (keyId: string) =>
  apiInstance.patch(API_ENDPOINTS.SITE_ADMIN.revokeKey(keyId))

export const restoreApiKey = (keyId: string) =>
  apiInstance.patch(API_ENDPOINTS.SITE_ADMIN.restoreKey(keyId))

export const blacklistApiKey = (keyId: string, reason?: string) =>
  apiInstance.patch(API_ENDPOINTS.SITE_ADMIN.blacklistKey(keyId), { reason })

export const deleteApiKey = (keyId: string) =>
  apiInstance.delete(API_ENDPOINTS.SITE_ADMIN.deleteKey(keyId))

// --- Subscriptions (per user) ---------------------------------------------

export const getUserSubscription = async (
  userId: string
): Promise<AdminSubscriptionDoc | null> => {
  const res = await apiInstance.get(API_ENDPOINTS.SITE_ADMIN.userSubscription(userId))
  return unwrap<AdminSubscriptionDoc>(res)
}

export const suspendSubscription = (userId: string, reason?: string) =>
  apiInstance.patch(`/api/v1/site-admin/users/${userId}/subscription/suspend`, { reason })

export const restoreSubscription = (userId: string) =>
  apiInstance.patch(`/api/v1/site-admin/users/${userId}/subscription/restore`)

export const expireSubscription = (userId: string, reason?: string) =>
  apiInstance.patch(`/api/v1/site-admin/users/${userId}/subscription/expire`, { reason })

export const extendSubscription = (userId: string, months: number) =>
  apiInstance.patch(`/api/v1/site-admin/users/${userId}/subscription/extend`, { months })

export const changeSubscriptionPlan = (
  userId: string,
  subscriptionType: "Free" | "Basic" | "Pro"
) =>
  apiInstance.patch(`/api/v1/site-admin/users/${userId}/subscription/change-plan`, {
    subscriptionType,
  })

// --- Audit / security ------------------------------------------------------

export const listAuditLogs = async (params: {
  from?: string
  to?: string
  cursor?: string
  limit?: number
}): Promise<AdminAuditEventDoc[]> => {
  const res = await apiInstance.get(API_ENDPOINTS.SITE_ADMIN.AUDIT_LOGS, { params })
  const data = unwrap<AdminAuditEventDoc[]>(res)
  return Array.isArray(data) ? data : []
}

export const listSecurityEvents = async (params: {
  from?: string
  to?: string
  cursor?: string
  limit?: number
}): Promise<AdminSecurityEventDoc[]> => {
  const res = await apiInstance.get(API_ENDPOINTS.SITE_ADMIN.SECURITY_EVENTS, {
    params,
  })
  const data = unwrap<AdminSecurityEventDoc[]>(res)
  return Array.isArray(data) ? data : []
}

// --- Metrics ---------------------------------------------------------------

export interface SeriesPoint {
  _id?: string
  date?: string
  count?: number
  [key: string]: unknown
}

export const getUserGrowth = async (): Promise<unknown> => {
  const res = await apiInstance.get(API_ENDPOINTS.SITE_ADMIN.METRICS_USER_GROWTH)
  return unwrap<unknown>(res)
}

export const getEngagementMetrics = async (): Promise<SeriesPoint[]> => {
  const res = await apiInstance.get(API_ENDPOINTS.SITE_ADMIN.METRICS_ENGAGEMENT)
  const data = unwrap<SeriesPoint[]>(res)
  return Array.isArray(data) ? data : []
}

export const getFeatureUsage = async (): Promise<SeriesPoint[]> => {
  const res = await apiInstance.get(API_ENDPOINTS.SITE_ADMIN.METRICS_FEATURE_USAGE)
  const data = unwrap<SeriesPoint[]>(res)
  return Array.isArray(data) ? data : []
}

export const getSubscriptionTrends = async (): Promise<SeriesPoint[]> => {
  const res = await apiInstance.get(
    API_ENDPOINTS.SITE_ADMIN.METRICS_SUBSCRIPTION_TRENDS
  )
  const data = unwrap<SeriesPoint[]>(res)
  return Array.isArray(data) ? data : []
}

export const getApiUsageStats = async (params?: {
  from?: string
  to?: string
}): Promise<{ tier?: string; buckets?: unknown[] }> => {
  const res = await apiInstance.get(API_ENDPOINTS.SITE_ADMIN.API_STATS_USAGE, {
    params,
  })
  return unwrap<{ tier?: string; buckets?: unknown[] }>(res) ?? {}
}
