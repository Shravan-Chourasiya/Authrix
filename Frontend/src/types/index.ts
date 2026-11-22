/**
 * Frontend view types.
 *
 * These mirror the shapes the backend actually returns (Mongoose documents
 * serialised to JSON). Where the backend uses an enum we reuse the same literals
 * so a value that renders correctly is also type-correct.
 */

export type Role = "user" | "developer" | "moderator" | "admin"
export type Plan = "Free" | "Basic" | "Pro"

/** Mirrors the User schema's `status` field. */
export type AccountStatus = "active" | "suspended" | "inactive"

/** Mirrors the User schema: the authenticated principal. */
export interface AuthUser {
  username: string
  email: string
  status: string
  /** Backend stores roles as an array; rank order is defined by ROLE_RANK. */
  role: string[]
  profile?: {
    firstName?: string
    lastName?: string
    bio?: string
    avatarUrl?: string
    country?: string
    city?: string
  }
  phone?: string
}

/** Mirrors the ApiKey schema. `keyHash` is never sent to the client. */
export interface ApiKey {
  _id: string
  userId: string
  name: string
  description?: string
  /** First 8 characters of the key, e.g. `tk_production_` truncation. */
  keyPrefix: string
  /** Last 4 characters, safe to show for identification. */
  keyHint: string
  subscriptionType: Plan
  scopes: string[]
  keyStatus: "active" | "revoked" | "expired" | "blacklisted"
  isRevoked: boolean
  isBlacklisted: boolean
  expiresAt?: string
  lastUsedAt?: string
  usageCount: number
  rateLimit: { requestsPerMinute: number; requestsPerHour: number }
  allowedIPs: string[]
  environment: "production" | "development" | "test"
  createdAt: string
  updatedAt: string
}

/** The one-time creation response — the plaintext key is shown once. */
export interface ApiKeyCreationResult {
  apiKey: string
  apiKeyId: string
  apiKeyPrefix: string
  apiKeyCreatorId: string
}

/** A single rollup bucket from GET /dashboard/api-keys. */
export interface MetricBucket {
  bucketStart: string
  apiKeyId?: string
  ownerId?: string
  granularity?: "5m" | "1h" | "1d"
  successCount?: number
  errorCount?: number
  /** Durations are stored as sums, never as averages. */
  successDurationSum?: number
  errorDurationSum?: number
  minDuration?: number | null
  maxDuration?: number | null
}

export interface UsagePoint {
  date: string
  requests: number
}

/** Flattened row used by the site-admin user table. */
export interface AdminUserRow {
  id: string
  email: string
  username: string
  role: Role
  status: "active" | "suspended" | "deleted"
  createdAt: string
  plan: Plan
}

export interface AdminKeyRow {
  id: string
  name: string
  maskedKey: string
  ownerEmail: string
  status: "active" | "revoked" | "expired" | "blacklisted"
  createdAt: string
  lastUsedAt: string | null
}

export interface SubscriptionRow {
  id: string
  userEmail: string
  plan: Plan
  status: "Active" | "Expired" | "Cancelled" | "Suspended" | "Pending"
  renewsAt: string
  amount: number
  autoRenew: boolean
}

export interface AdminMetric {
  label: string
  points: { date: string; value: number }[]
}

export interface AuditLogRow {
  id: string
  timestamp: string
  adminEmail: string
  action: string
  targetId: string
  result: "success" | "failure"
}

export interface SecurityEventRow {
  id: string
  timestamp: string
  type: string
  severity: "low" | "medium" | "high" | "critical"
  targetEmail: string
  detail: string
}
