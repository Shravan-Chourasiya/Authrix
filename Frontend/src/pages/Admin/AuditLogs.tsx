import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/Badge"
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
import { FileText, RefreshCw } from "lucide-react"
import { type AdminAuditEventDoc, listAuditLogs, serverMessage } from "@/lib/adminApi"
import { formatDateTime } from "@/lib/metrics"

const PAGE_SIZE = 50

/**
 * The backend paginates audit records with a timestamp cursor: pass the last
 * seen timestamp as `?cursor=` to get the next page, newest first.
 */
const AdminAuditLogs = () => {
  const [logs, setLogs] = useState<AdminAuditEventDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exhausted, setExhausted] = useState(false)

  const loadFirstPage = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const page = await listAuditLogs({ limit: PAGE_SIZE })
      setLogs(page)
      setExhausted(page.length < PAGE_SIZE)
    } catch (err) {
      setError(serverMessage(err, "Could not load audit logs."))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadFirstPage()
  }, [loadFirstPage])

  const loadMore = async () => {
    const last = logs[logs.length - 1]
    if (!last?.timestamp) return
    setLoadingMore(true)
    try {
      const page = await listAuditLogs({
        limit: PAGE_SIZE,
        cursor: new Date(last.timestamp).toISOString(),
      })
      setLogs((prev) => [...prev, ...page])
      setExhausted(page.length < PAGE_SIZE)
    } catch (err) {
      setError(serverMessage(err, "Could not load more audit logs."))
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit logs"
        description="Every administrative request made through the site-admin API, newest first."
        actions={
          <Button variant="outline" onClick={() => void loadFirstPage()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : error && logs.length === 0 ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive-container p-6">
          <p className="text-sm text-on-surface">{error}</p>
          <Button variant="outline" className="mt-4" onClick={() => void loadFirstPage()}>
            Try again
          </Button>
        </div>
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-10 w-10" />}
          title="No audit records yet"
          description="Administrative actions will appear here as soon as any are taken."
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Request</TableHead>
                <TableHead>Result</TableHead>
                <TableHead className="hidden md:table-cell">Actor</TableHead>
                <TableHead className="hidden lg:table-cell">IP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.map((log) => {
                const failed =
                  (log.httpStatusCode ?? 200) >= 400 || Boolean(log.error)
                return (
                  <TableRow key={log._id}>
                    <TableCell className="whitespace-nowrap text-secondary">
                      {formatDateTime(log.timestamp)}
                    </TableCell>
                    <TableCell>
                      <code className="text-code text-on-surface">
                        {log.method ?? "?"} {log.route ?? "—"}
                      </code>
                    </TableCell>
                    <TableCell>
                      <Badge variant={failed ? "revoked" : "active"}>
                        {log.httpStatusCode ?? (failed ? "error" : "ok")}
                      </Badge>
                      {log.error && (
                        <span className="ml-2 text-xs text-secondary">{log.error}</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-secondary md:table-cell">
                      {log.actorEmail ?? log.actorId ?? "—"}
                    </TableCell>
                    <TableCell className="hidden text-secondary lg:table-cell">
                      {log.ip ?? "—"}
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
                disabled={loadingMore}
              >
                {loadingMore ? "Loading…" : `Load ${PAGE_SIZE} more`}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default AdminAuditLogs
