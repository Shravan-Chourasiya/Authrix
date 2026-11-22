import { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/Badge"
import { Select } from "@/components/ui/Select"
import { Skeleton } from "@/components/ui/Skeleton"
import { EmptyState } from "@/components/ui/EmptyState"
import { PageHeader } from "@/components/Layout/PageHeader"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table"
import { AlertTriangle, RefreshCw } from "lucide-react"
import {
  type AdminSecurityEventDoc,
  listSecurityEvents,
  serverMessage,
} from "@/lib/adminApi"
import { formatDateTime } from "@/lib/metrics"

const PAGE_SIZE = 50

const SEVERITY_OPTIONS = [
  { value: "all", label: "All severities" },
  { value: "critical", label: "Critical only" },
  { value: "elevated", label: "Elevated only" },
]

/**
 * Severity is derived from the recorded status code and error code, both of
 * which the collectors store. Nothing is invented: an event is "critical" only
 * when it represents an authentication failure, and "elevated" for other 4xx.
 */
const severityOf = (event: AdminSecurityEventDoc): "critical" | "elevated" | "info" => {
  const status = event.httpStatusCode ?? 0
  const authError = ["INVALID_TOKEN", "TOKEN_EXPIRED", "BLACKLISTED", "REVOKED_KEY"]
  if (status === 401 || (event.error && authError.includes(event.error)))
    return "critical"
  if (status >= 400) return "elevated"
  return "info"
}

const AdminSecurityEvents = () => {
  const [events, setEvents] = useState<AdminSecurityEventDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [loadMoreLoading, setLoadMoreLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exhausted, setExhausted] = useState(false)
  const [severity, setSeverity] = useState("all")

  const loadFirstPage = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const page = await listSecurityEvents({ limit: PAGE_SIZE })
      setEvents(page)
      setExhausted(page.length < PAGE_SIZE)
    } catch (err) {
      setError(serverMessage(err, "Could not load security events."))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadFirstPage()
  }, [loadFirstPage])

  const loadMore = async () => {
    const last = events[events.length - 1]
    if (!last?.timestamp) return
    setLoadMoreLoading(true)
    try {
      const page = await listSecurityEvents({
        limit: PAGE_SIZE,
        cursor: new Date(last.timestamp).toISOString(),
      })
      setEvents((prev) => [...prev, ...page])
      setExhausted(page.length < PAGE_SIZE)
    } catch (err) {
      setError(serverMessage(err, "Could not load more security events."))
    } finally {
      setLoadMoreLoading(false)
    }
  }

  const visible = useMemo(() => {
    if (severity === "all") return events
    return events.filter((e) => severityOf(e) === severity)
  }, [events, severity])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security events"
        description="Rejected requests recorded by the security and admin collectors, newest first."
        actions={
          <>
            <Select
              value={severity}
              onValueChange={setSeverity}
              options={SEVERITY_OPTIONS}
              aria-label="Filter by severity"
              className="sm:w-44"
            />
            <Button variant="outline" onClick={() => void loadFirstPage()}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </>
        }
      />

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : error && events.length === 0 ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive-container p-6">
          <p className="text-sm text-on-surface">{error}</p>
          <Button variant="outline" className="mt-4" onClick={() => void loadFirstPage()}>
            Try again
          </Button>
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<AlertTriangle className="h-10 w-10" />}
          title={events.length === 0 ? "No security events" : "Nothing at that severity"}
          description={
            events.length === 0
              ? "Rejected requests and authentication failures will appear here."
              : "Try a different severity filter."
          }
          action={
            events.length === 0 ? undefined : (
              <Button variant="outline" onClick={() => setSeverity("all")}>
                Show all severities
              </Button>
            )
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Request</TableHead>
                <TableHead className="hidden md:table-cell">Reason</TableHead>
                <TableHead className="hidden lg:table-cell">Source IP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((event) => {
                const level = severityOf(event)
                return (
                  <TableRow key={event._id}>
                    <TableCell className="whitespace-nowrap text-secondary">
                      {formatDateTime(event.timestamp)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          level === "critical"
                            ? "revoked"
                            : level === "elevated"
                              ? "suspended"
                              : "neutral"
                        }
                      >
                        {level}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <code className="text-code text-on-surface">
                        {event.method ?? "?"} {event.route ?? "—"}
                      </code>
                    </TableCell>
                    <TableCell className="hidden text-secondary md:table-cell">
                      {event.error ?? event.httpStatusCode ?? "—"}
                    </TableCell>
                    <TableCell className="hidden text-secondary lg:table-cell">
                      {event.ip ?? "—"}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          {!exhausted && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                onClick={() => void loadMore()}
                disabled={loadMoreLoading}
              >
                {loadMoreLoading ? "Loading…" : `Load ${PAGE_SIZE} more`}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default AdminSecurityEvents
