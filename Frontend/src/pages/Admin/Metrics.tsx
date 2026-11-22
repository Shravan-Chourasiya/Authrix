import { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/Skeleton"
import { PageHeader } from "@/components/Layout/PageHeader"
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
import { RefreshCw } from "lucide-react"
import {
  type SeriesPoint,
  getEngagementMetrics,
  getFeatureUsage,
  getSubscriptionTrends,
  getUserGrowth,
  serverMessage,
} from "@/lib/adminApi"

interface ChartSection {
  key: string
  title: string
  description: string
  points: { label: string; value: number }[]
  chart: "line" | "bar"
}

/**
 * `/_id` (or `date`) carries the bucket key and `count` the value across these
 * aggregation endpoints. Rows are normalised defensively because the four
 * endpoints return different field names for the same idea.
 */
const toPoints = (rows: SeriesPoint[]): { label: string; value: number }[] =>
  rows
    .map((row) => {
      const label = String(row._id ?? row.date ?? row.month ?? "")
      const raw =
        row.count ??
        row.total ??
        row.value ??
        row.users ??
        row.requests ??
        (typeof row._id === "number" ? row._id : undefined)
      return { label, value: Number(raw ?? 0) }
    })
    .filter((point) => point.label !== "" && Number.isFinite(point.value))

const AdminMetrics = () => {
  const [sections, setSections] = useState<ChartSection[]>([])
  const [userGrowth, setUserGrowth] = useState<SeriesPoint[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // State is applied inside the promise callback rather than in the effect body,
  // so mounting this page does not produce a cascading synchronous render.
  const load = useCallback((): Promise<void> => {
    // Each endpoint is independent — one failing must not blank the rest.
    return Promise.allSettled([
      getUserGrowth(),
      getEngagementMetrics(),
      getFeatureUsage(),
      getSubscriptionTrends(),
    ]).then(([growth, engagement, features, trends]) => {
    setError(null)
    const failures = [growth, engagement, features, trends].filter(
      (r) => r.status === "rejected"
    )
    if (failures.length > 0) {
      setError(
        serverMessage(
          (failures[0] as PromiseRejectedResult).reason,
          "Some metric series could not be loaded."
        )
      )
    }

    if (growth.status === "fulfilled") {
      const payload = growth.value as { stats?: SeriesPoint[]; growth?: SeriesPoint[] }
      setUserGrowth(Array.isArray(payload?.growth) ? payload.growth : [])
    } else {
      setUserGrowth([])
    }

    const built: ChartSection[] = []
    if (engagement.status === "fulfilled") {
      built.push({
        key: "engagement",
        title: "Engagement",
        description: "Active usage over the reported window.",
        points: toPoints(engagement.value),
        chart: "line",
      })
    }
    if (features.status === "fulfilled") {
      built.push({
        key: "features",
        title: "Feature usage",
        description: "Requests grouped by product surface.",
        points: toPoints(features.value),
        chart: "bar",
      })
    }
    if (trends.status === "fulfilled") {
      built.push({
        key: "subscriptions",
        title: "Subscription trends",
        description: "Plan changes over time.",
        points: toPoints(trends.value),
        chart: "line",
      })
    }
    setSections(built)
    setLoading(false)
    })
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const growthPoints = useMemo(() => toPoints(userGrowth), [userGrowth])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Metrics"
        description="Platform-wide aggregates. Empty charts mean the aggregation returned no rows for the window."
        actions={
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      {error && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive-container p-4">
          <p className="text-sm text-on-surface">{error}</p>
        </div>
      )}

      <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
        <h2 className="text-h4 font-semibold text-on-surface">User growth</h2>
        {loading ? (
          <Skeleton className="mt-4 h-64 w-full" />
        ) : growthPoints.length === 0 ? (
          <p className="mt-4 text-sm text-secondary">
            No growth data was returned for the current window.
          </p>
        ) : (
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={growthPoints}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-outline-variant)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="var(--color-text-muted)" />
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
                  dataKey="value"
                  stroke="var(--color-primary)"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-72 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {sections.map((section) => (
            <section
              key={section.key}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6"
            >
              <h2 className="text-h4 font-semibold text-on-surface">{section.title}</h2>
              <p className="mt-1 text-sm text-secondary">{section.description}</p>
              {section.points.length === 0 ? (
                <p className="mt-4 text-sm text-secondary">
                  No rows returned for this series.
                </p>
              ) : (
                <div className="mt-4 h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    {section.chart === "bar" ? (
                      <BarChart data={section.points}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--color-outline-variant)"
                        />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11 }}
                          stroke="var(--color-text-muted)"
                        />
                        <YAxis tick={{ fontSize: 11 }} stroke="var(--color-text-muted)" />
                        <Tooltip
                          contentStyle={{
                            background: "var(--color-surface-container-high)",
                            border: "1px solid var(--color-outline-variant)",
                            borderRadius: 8,
                          }}
                        />
                        <Bar
                          dataKey="value"
                          fill="var(--color-primary)"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    ) : (
                      <LineChart data={section.points}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--color-outline-variant)"
                        />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11 }}
                          stroke="var(--color-text-muted)"
                        />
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
                          dataKey="value"
                          stroke="var(--color-primary)"
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

export default AdminMetrics
