import { useCallback, useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Select } from "@/components/ui/Select"
import { StatCard } from "@/components/ui/StatCard"
import { Skeleton } from "@/components/ui/Skeleton"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/EmptyState"
import { PageHeader } from "@/components/Layout/PageHeader"
import { Activity, AlertTriangle, Clock, Key, RefreshCw } from "lucide-react"
import type { ApiKey, MetricBucket } from "@/types"
import { apiInstance } from "@/lib/axiosInstance"
import { API_ENDPOINTS } from "@/constants"
import {
  averageLatencyMs,
  errorRate as computeErrorRate,
  toUsagePoints,
  totalErrors,
  totalRequests,
  windowForDays,
} from "@/lib/metrics"

const RANGE_OPTIONS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
]

const Usage = () => {
  const [range, setRange] = useState("30")
  const [keys, setKeys] = useState<ApiKey[]>([])
  const [buckets, setBuckets] = useState<MetricBucket[]>([])
  const [error, setError] = useState<string | null>(null)
  // Which range the data on screen actually belongs to. Deriving both loading
  // and the "updating" hint from this keeps the mount effect free of any
  // synchronous state update.
  const [loadedRange, setLoadedRange] = useState<string | null>(null)

  const loading = loadedRange === null
  const updating = loadedRange !== null && loadedRange !== range

  // State is applied inside the promise callback rather than in the effect body,
  // so changing the range does not produce a cascading synchronous render.
  const load = useCallback((): Promise<void> => {
    const { from, to } = windowForDays(Number(range))
    return Promise.allSettled([
      apiInstance.get(API_ENDPOINTS.APIKEY.LIST),
      apiInstance.get(API_ENDPOINTS.STATS.ALL_KEYS, { params: { from, to } }),
    ]).then(([keysResult, metricsResult]) => {
    setError(null)

    if (keysResult.status === "fulfilled") {
      const data = keysResult.value.data?.data
      setKeys(Array.isArray(data) ? (data as ApiKey[]) : [])
    }

    if (metricsResult.status === "fulfilled") {
      const data = metricsResult.value.data?.data?.buckets
      setBuckets(Array.isArray(data) ? (data as MetricBucket[]) : [])
    } else {
      const status = (metricsResult.reason as { response?: { status?: number } })
        ?.response?.status
      // The metrics endpoint returns 404 when the account has no keys yet.
      if (status && status !== 404) {
        setError(
          (metricsResult.reason as { response?: { data?: { message?: string } } })
            ?.response?.data?.message ?? "Could not load usage metrics."
        )
      }
      setBuckets([])
    }

    setLoadedRange(range)
    })
  }, [range])

  useEffect(() => {
    void load()
  }, [load])

  const points = useMemo(() => toUsagePoints(buckets), [buckets])
  const total = useMemo(() => totalRequests(buckets), [buckets])
  const failures = useMemo(() => totalErrors(buckets), [buckets])
  const failureRate = useMemo(() => computeErrorRate(buckets), [buckets])
  const latency = useMemo(() => averageLatencyMs(buckets), [buckets])

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usage"
        description="Request volume and reliability across all of your API keys."
        actions={
          <Select
            value={range}
            onValueChange={setRange}
            options={RANGE_OPTIONS}
            aria-label="Date range"
            className="sm:w-48"
          />
        }
      />

      {updating && (
        <p role="status" className="text-sm text-secondary">
          Updating metrics for the last {range} days…
        </p>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive-container p-4">
          <p className="text-sm text-on-surface">{error}</p>
          <Button variant="outline" className="mt-4" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<Activity className="h-5 w-5" />}
          value={total.toLocaleString()}
          label={`Requests (last ${range} days)`}
        />
        <StatCard
          icon={<AlertTriangle className="h-5 w-5" />}
          value={failures.toLocaleString()}
          label="Failed requests"
        />
        <StatCard
          icon={<AlertTriangle className="h-5 w-5" />}
          value={`${(failureRate * 100).toFixed(1)}%`}
          label="Error rate"
        />
        <StatCard
          icon={<Clock className="h-5 w-5" />}
          value={latency === null ? "—" : `${Math.round(latency)} ms`}
          label="Mean latency"
        />
      </div>

      {keys.length === 0 ? (
        <EmptyState
          icon={<Key className="h-10 w-10" />}
          title="No API keys yet"
          description="Usage appears once a key exists and has served requests."
          action={
            <Button asChild>
              <Link to="/keys">Create key</Link>
            </Button>
          }
        />
      ) : points.length === 0 ? (
        <div className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
          <p className="text-sm text-secondary">
            No requests have been recorded in the last {range} days.
          </p>
        </div>
      ) : (
        <>
          <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
            <h2 className="text-h4 font-semibold text-on-surface">Requests over time</h2>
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
          </section>

          <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
            <h2 className="text-h4 font-semibold text-on-surface">Daily breakdown</h2>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={points}>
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
                  <Bar dataKey="requests" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      )}
    </div>
  )
}

export default Usage
