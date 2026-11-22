import { useCallback, useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { useAuth } from "@/contexts/AuthContext"
import { StatCard } from "@/components/ui/StatCard"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/Badge"
import { Skeleton } from "@/components/ui/Skeleton"
import { EmptyState } from "@/components/ui/EmptyState"
import { PageHeader } from "@/components/Layout/PageHeader"
import { Activity, AlertTriangle, Clock, Key, Plus } from "lucide-react"
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import type { ApiKey, MetricBucket } from "@/types"
import { apiInstance } from "@/lib/axiosInstance"
import { API_ENDPOINTS } from "@/constants"
import {
  averageLatencyMs,
  errorRate,
  formatDateTime,
  toUsagePoints,
  totalRequests,
  windowForDays,
} from "@/lib/metrics"

const Dashboard = () => {
  const { user } = useAuth()
  const [keys, setKeys] = useState<ApiKey[]>([])
  const [buckets, setBuckets] = useState<MetricBucket[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // State is applied inside the promise callback rather than in the effect body,
  // so mounting this page does not produce a cascading synchronous render.
  const load = useCallback((): Promise<void> => {
    const { from, to } = windowForDays(30)
    // Both calls are independent; a metrics failure must not hide the key list.
    return Promise.allSettled([
      apiInstance.get(API_ENDPOINTS.APIKEY.LIST),
      apiInstance.get(API_ENDPOINTS.STATS.ALL_KEYS, { params: { from, to } }),
    ]).then(([keysResult, metricsResult]) => {
      setError(null)

      if (keysResult.status === "fulfilled") {
        const data = keysResult.value.data?.data
        setKeys(Array.isArray(data) ? (data as ApiKey[]) : [])
      } else {
        setError("Could not load your API keys.")
      }

      if (metricsResult.status === "fulfilled") {
        const data = metricsResult.value.data?.data?.buckets
        setBuckets(Array.isArray(data) ? (data as MetricBucket[]) : [])
      } else {
        // A 404 here means the account has no keys yet, which is not an error.
        setBuckets([])
      }

      setLoading(false)
    })
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const activeKeys = useMemo(
    () => keys.filter((k) => k.keyStatus === "active").length,
    [keys]
  )
  const points = useMemo(() => toUsagePoints(buckets), [buckets])
  const total = useMemo(() => totalRequests(buckets), [buckets])
  const latency = useMemo(() => averageLatencyMs(buckets), [buckets])
  const failureRate = useMemo(() => errorRate(buckets), [buckets])

  const lastUsed = useMemo(() => {
    const dates = keys
      .map((k) => (k.lastUsedAt ? new Date(k.lastUsedAt).getTime() : 0))
      .filter((t) => t > 0)
    if (dates.length === 0) return null
    return new Date(Math.max(...dates)).toISOString()
  }, [keys])

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back${user?.username ? `, ${user.username}` : ""}`}
        description="Activity across your API keys in the last 30 days."
        actions={
          <Button asChild>
            <Link to="/keys">
              <Plus className="h-4 w-4" /> Create key
            </Link>
          </Button>
        }
      />

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive-container p-4"
        >
          <p className="text-sm text-on-surface">{error}</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<Key className="h-5 w-5" />}
          value={activeKeys}
          label={`Active keys (${keys.length} total)`}
          loading={loading}
        />
        <StatCard
          icon={<Activity className="h-5 w-5" />}
          value={total.toLocaleString()}
          label="Requests (30 days)"
          loading={loading}
        />
        <StatCard
          icon={<AlertTriangle className="h-5 w-5" />}
          value={`${(failureRate * 100).toFixed(1)}%`}
          label="Error rate (30 days)"
          loading={loading}
        />
        <StatCard
          icon={<Clock className="h-5 w-5" />}
          value={latency === null ? "—" : `${Math.round(latency)} ms`}
          label="Mean latency (30 days)"
          loading={loading}
        />
      </div>

      <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-h4 font-semibold text-on-surface">Requests over time</h2>
          <Badge variant="neutral">Last 30 days</Badge>
        </div>

        {loading ? (
          <Skeleton className="mt-4 h-72 w-full" />
        ) : keys.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<Key className="h-10 w-10" />}
              title="No API keys yet"
              description="Create a key and its traffic will start appearing here."
              action={
                <Button asChild>
                  <Link to="/keys">
                    <Plus className="h-4 w-4" /> Create key
                  </Link>
                </Button>
              }
            />
          </div>
        ) : points.length === 0 ? (
          <p className="mt-4 text-sm text-secondary">
            No requests have been recorded in the last 30 days.
          </p>
        ) : (
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-outline-variant)" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="var(--color-text-muted)" />
                <YAxis tick={{ fontSize: 11 }} stroke="var(--color-text-muted)" />
                <Tooltip
                  contentStyle={{
                    background: "var(--color-surface-container-high)",
                    border: "1px solid var(--color-outline-variant)",
                    borderRadius: 8,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="requests"
                  stroke="var(--color-primary)"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
        <h2 className="text-h4 font-semibold text-on-surface">Your keys</h2>
        {loading ? (
          <Skeleton className="mt-4 h-24 w-full" />
        ) : keys.length === 0 ? (
          <p className="mt-4 text-sm text-secondary">
            You have not created any API keys yet.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-outline-variant">
            {keys.slice(0, 5).map((k) => (
              <li key={k._id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <Link
                    to={`/keys/${k._id}`}
                    className="text-sm font-medium text-on-surface hover:text-primary"
                  >
                    {k.name}
                  </Link>
                  <p className="text-xs text-secondary">
                    {k.keyPrefix}••••{k.keyHint} · {k.environment}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-secondary">
                    Last used {lastUsed && k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "never"}
                  </span>
                  <Badge
                    variant={
                      k.keyStatus === "active"
                        ? "active"
                        : k.keyStatus === "expired"
                          ? "pending"
                          : "revoked"
                    }
                  >
                    {k.keyStatus}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
        {keys.length > 5 && (
          <div className="mt-4">
            <Button variant="outline" asChild>
              <Link to="/keys">View all {keys.length} keys</Link>
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}

export default Dashboard
