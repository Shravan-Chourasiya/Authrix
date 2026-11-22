import type { MetricBucket, UsagePoint } from "@/types"

/**
 * Helpers for the rollup buckets returned by
 * `GET /api/v1/dashboard/api-keys[?from&to]`.
 *
 * The backend stores durations as sums and counts per bucket, never as averages
 * (see Backend/src/modules/metrics/types/rollupData.type.ts), so every average is
 * recomputed here from the underlying sums. Nothing is estimated or interpolated.
 */

const requestsOf = (b: MetricBucket): number =>
  (b.successCount ?? 0) + (b.errorCount ?? 0)

export const totalRequests = (buckets: MetricBucket[]): number =>
  buckets.reduce((sum, b) => sum + requestsOf(b), 0)

export const totalErrors = (buckets: MetricBucket[]): number =>
  buckets.reduce((sum, b) => sum + (b.errorCount ?? 0), 0)

export const errorRate = (buckets: MetricBucket[]): number => {
  const total = totalRequests(buckets)
  if (total === 0) return 0
  return totalErrors(buckets) / total
}

/** Request-weighted mean latency across buckets, in milliseconds. */
export const averageLatencyMs = (buckets: MetricBucket[]): number | null => {
  let weighted = 0
  let counted = 0
  for (const b of buckets) {
    const durationSum =
      Number(b.successDurationSum ?? 0) + Number(b.errorDurationSum ?? 0)
    weighted += durationSum
    counted += requestsOf(b)
  }
  if (counted === 0) return null
  return weighted / counted
}

/**
 * Collapses buckets into per-day points. `bucketStart` values arrive as ISO
 * strings; we group on the UTC calendar date so a chart of a 7-day window shows
 * seven points regardless of which rollup tier served it.
 */
export const toUsagePoints = (buckets: MetricBucket[]): UsagePoint[] => {
  const byDay = new Map<string, number>()
  for (const b of buckets) {
    if (!b.bucketStart) continue
    const day = String(b.bucketStart).slice(0, 10)
    byDay.set(day, (byDay.get(day) ?? 0) + requestsOf(b))
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, requests]) => ({ date, requests }))
}

/** ISO `from`/`to` window covering the last `days` days, ending now. */
export const windowForDays = (days: number): { from: string; to: string } => {
  const to = new Date()
  const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000)
  return { from: from.toISOString(), to: to.toISOString() }
}

export const formatNumber = (value: number): string =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value)

export const formatDateTime = (value?: string | null): string => {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export const formatDate = (value?: string | null): string => {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}
