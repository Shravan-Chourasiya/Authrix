import { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/Badge"
import { Input } from "@/components/ui/Input"
import { StatCard } from "@/components/ui/StatCard"
import { Skeleton } from "@/components/ui/Skeleton"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { PageHeader } from "@/components/Layout/PageHeader"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts"
import { Activity, AlertTriangle, ArrowLeft, Clock, Trash2 } from "lucide-react"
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

/** Scopes are limited by the ApiKey schema enum on the backend. */
const AVAILABLE_SCOPES = ["read", "write", "delete", "admin"]

const KeyDetail = () => {
  const { keyId } = useParams<{ keyId: string }>()
  const navigate = useNavigate()

  const [apiKey, setApiKey] = useState<ApiKey | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [buckets, setBuckets] = useState<MetricBucket[]>([])
  const [metricsError, setMetricsError] = useState<string | null>(null)
  const [metricsLoading, setMetricsLoading] = useState(true)

  const [form, setForm] = useState({ name: "", description: "", scopes: [] as string[], allowedIPs: "" })
  const [saving, setSaving] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // There is no owner-facing "get one key" route, so metadata comes from the list.
  const loadKey = useCallback(async () => {
    if (!keyId) return
    setLoadError(null)
    try {
      const res = await apiInstance.get(API_ENDPOINTS.APIKEY.LIST)
      const all: ApiKey[] = Array.isArray(res.data?.data) ? res.data.data : []
      const found = all.find((k) => k._id === keyId) ?? null
      setApiKey(found)
      if (!found) setLoadError("That API key does not exist, or it belongs to another account.")
      else
        setForm({
          name: found.name,
          description: found.description ?? "",
          scopes: found.scopes ?? [],
          allowedIPs: (found.allowedIPs ?? []).join(", "),
        })
    } catch (err) {
      setLoadError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not load this API key."
      )
    } finally {
      setLoading(false)
    }
  }, [keyId])

  const loadMetrics = useCallback(async () => {
    if (!keyId) return
    setMetricsLoading(true)
    setMetricsError(null)
    try {
      const { from, to } = windowForDays(7)
      const res = await apiInstance.get(API_ENDPOINTS.STATS.forKey(keyId), {
        params: { from, to },
      })
      setBuckets(Array.isArray(res.data?.data?.buckets) ? res.data.data.buckets : [])
    } catch (err) {
      setMetricsError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not load usage for this key."
      )
    } finally {
      setMetricsLoading(false)
    }
  }, [keyId])

  useEffect(() => {
    void loadKey()
    void loadMetrics()
  }, [loadKey, loadMetrics])

  const points = useMemo(() => toUsagePoints(buckets), [buckets])
  const total = useMemo(() => totalRequests(buckets), [buckets])
  const latency = useMemo(() => averageLatencyMs(buckets), [buckets])
  const failureRate = useMemo(() => errorRate(buckets), [buckets])

  const toggleScope = (scope: string) => {
    setForm((prev) => ({
      ...prev,
      scopes: prev.scopes.includes(scope)
        ? prev.scopes.filter((s) => s !== scope)
        : [...prev.scopes, scope],
    }))
  }

  const handleSave = async () => {
    if (!apiKey) return
    if (form.name.trim().length < 5 || form.name.trim().length > 50) {
      toast.error("Name must be between 5 and 50 characters.")
      return
    }
    if (form.scopes.length === 0) {
      toast.error("Select at least one scope.")
      return
    }
    try {
      setSaving(true)
      const allowedIPs = form.allowedIPs
        .split(",")
        .map((ip) => ip.trim())
        .filter((ip) => ip.length > 0)

      // One PATCH route handles every mutable field, wrapped in keyUpdatesDetails.
      await apiInstance.patch(API_ENDPOINTS.APIKEY.update(apiKey._id), {
        keyId: apiKey._id,
        keyUpdatesDetails: {
          name: form.name.trim(),
          ...(form.description.trim() ? { description: form.description.trim() } : {}),
          scopes: form.scopes,
          allowedIPs,
        },
      })
      toast.success("API key updated")
      await loadKey()
    } catch (err) {
      toast.error(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not update the API key."
      )
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!apiKey) return
    setDeleting(true)
    try {
      await apiInstance.delete(API_ENDPOINTS.APIKEY.remove(apiKey._id))
      toast.success(`Deleted ${apiKey.name}`)
      navigate("/keys")
    } catch (err) {
      toast.error(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not delete the API key."
      )
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    )
  }

  if (!apiKey) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" size="sm" onClick={() => navigate("/keys")}>
          <ArrowLeft className="h-4 w-4" /> Back to keys
        </Button>
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive-container p-6">
          <p className="text-sm text-on-surface">{loadError}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => navigate("/keys")}>
        <ArrowLeft className="h-4 w-4" /> Back to keys
      </Button>

      <PageHeader
        title={apiKey.name}
        description={apiKey.description || "No description provided."}
        meta={
          <>
            <Badge
              variant={
                apiKey.keyStatus === "active"
                  ? "active"
                  : apiKey.keyStatus === "expired"
                    ? "pending"
                    : "revoked"
              }
            >
              {apiKey.keyStatus}
            </Badge>
            <Badge variant="neutral">{apiKey.environment}</Badge>
            <code className="text-code text-secondary">
              {apiKey.keyPrefix}••••{apiKey.keyHint}
            </code>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<Activity className="h-5 w-5" />}
          value={total.toLocaleString()}
          label="Requests (7 days)"
          loading={metricsLoading}
        />
        <StatCard
          icon={<AlertTriangle className="h-5 w-5" />}
          value={`${(failureRate * 100).toFixed(1)}%`}
          label="Error rate (7 days)"
          loading={metricsLoading}
        />
        <StatCard
          icon={<Clock className="h-5 w-5" />}
          value={latency === null ? "—" : `${Math.round(latency)} ms`}
          label="Mean latency (7 days)"
          loading={metricsLoading}
        />
        <StatCard
          icon={<Activity className="h-5 w-5" />}
          value={formatDateTime(apiKey.lastUsedAt)}
          label="Last used"
        />
      </div>

      <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
        <h2 className="text-h4 font-semibold text-on-surface">
          Requests over time
        </h2>
        {metricsLoading ? (
          <Skeleton className="mt-4 h-64 w-full" />
        ) : metricsError ? (
          <div role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive-container p-4">
            <p className="text-sm text-on-surface">{metricsError}</p>
          </div>
        ) : points.length === 0 ? (
          <p className="mt-4 text-sm text-secondary">
            No requests recorded for this key in the last 7 days.
          </p>
        ) : (
          <div className="mt-4 h-64">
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
        <h2 className="text-h4 font-semibold text-on-surface">Configuration</h2>
        <div className="mt-4 space-y-4">
          <Input
            label="Name"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          />
          <Input
            label="Description"
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          />

          <fieldset>
            <legend className="mb-2 block text-sm font-medium text-on-surface">
              Scopes
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {AVAILABLE_SCOPES.map((scope) => (
                <label
                  key={scope}
                  className="flex items-center gap-2 rounded-md border border-outline-variant px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={form.scopes.includes(scope)}
                    onChange={() => toggleScope(scope)}
                    className="rounded border-outline"
                  />
                  <code className="text-code text-on-surface">{scope}</code>
                </label>
              ))}
            </div>
          </fieldset>

          <Input
            label="Allowed IP addresses"
            value={form.allowedIPs}
            onChange={(e) => setForm((p) => ({ ...p, allowedIPs: e.target.value }))}
            hint="Comma separated. Leave empty to allow any address."
          />

          <p className="text-sm text-secondary">
            Rate limit: {apiKey.rateLimit?.requestsPerMinute ?? "—"} requests/minute,{" "}
            {apiKey.rateLimit?.requestsPerHour ?? "—"} requests/hour.
          </p>

          <div className="flex justify-end">
            <Button onClick={() => void handleSave()} disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-destructive/40 bg-destructive-container p-6">
        <h2 className="text-h4 font-semibold text-on-surface">Delete this key</h2>
        <p className="mt-1 text-sm text-secondary">
          Deletion is immediate and permanent. Requests signed with this key will be
          rejected as soon as it is removed.
        </p>
        <div className="mt-4">
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="h-4 w-4" /> Delete key
          </Button>
        </div>
      </section>

      <ConfirmDialog
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete this API key?"
        description="Requests signed with this key will be rejected immediately. This cannot be undone."
        confirmText={deleting ? "Deleting…" : "Delete key"}
        onConfirm={() => void handleDelete()}
      />
    </div>
  )
}

export default KeyDetail
