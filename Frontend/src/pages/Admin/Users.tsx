import { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/Badge"
import { Select } from "@/components/ui/Select"
import { Skeleton } from "@/components/ui/Skeleton"
import { SearchInput } from "@/components/ui/SearchInput"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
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
import { Eye, KeyRound, RefreshCw, ShieldOff, ShieldCheck, Users as UsersIcon } from "lucide-react"
import {
  type AdminUserDoc,
  forcePasswordReset,
  listUsers,
  modifyUser,
  restoreUser,
  serverMessage,
} from "@/lib/adminApi"
import { formatDate } from "@/lib/metrics"

const ROLE_OPTIONS = [
  { value: "all", label: "All roles" },
  { value: "user", label: "User" },
  { value: "developer", label: "Developer" },
  { value: "moderator", label: "Moderator" },
  { value: "admin", label: "Admin" },
]

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "suspended", label: "Suspended" },
]

const statusVariant = (user: AdminUserDoc): "active" | "suspended" | "revoked" | "pending" => {
  if (user.isDeleted) return "revoked"
  if (user.isBlackListed) return "revoked"
  if (user.status === "active") return "active"
  return "suspended"
}

const statusLabel = (user: AdminUserDoc): string => {
  if (user.isDeleted) return "deleted"
  if (user.isBlackListed) return "blacklisted"
  return user.status
}

const AdminUsers = () => {
  const navigate = useNavigate()
  const [users, setUsers] = useState<AdminUserDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [role, setRole] = useState("all")
  const [status, setStatus] = useState("all")
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pendingReset, setPendingReset] = useState<AdminUserDoc | null>(null)

  const load = useCallback(async () => {
    setError(null)
    setLoading(true)
    try {
      setUsers(await listUsers())
    } catch (err) {
      setError(serverMessage(err, "Could not load users."))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return users.filter((u) => {
      if (role !== "all" && !(u.role ?? []).includes(role)) return false
      if (status !== "all" && statusLabel(u) !== status && u.status !== status)
        return false
      if (!term) return true
      return (
        u.username?.toLowerCase().includes(term) ||
        u.email?.toLowerCase().includes(term)
      )
    })
  }, [users, search, role, status])

  const runAction = async (
    user: AdminUserDoc,
    label: string,
    action: () => Promise<unknown>
  ) => {
    setBusyId(user._id)
    try {
      await action()
      toast.success(`${label} — ${user.username}`)
      await load()
    } catch (err) {
      toast.error(serverMessage(err, `Could not complete: ${label}`))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Every account on the platform. Actions here are recorded in the admin audit log."
        actions={
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput
          label="Search users by username or email"
          value={search}
          onChange={setSearch}
          placeholder="Search by username or email"
        />
        <Select
          value={role}
          onValueChange={setRole}
          options={ROLE_OPTIONS}
          aria-label="Filter by role"
          className="sm:w-40"
        />
        <Select
          value={status}
          onValueChange={setStatus}
          options={STATUS_OPTIONS}
          aria-label="Filter by status"
          className="sm:w-40"
        />
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive-container p-6">
          <p className="text-sm text-on-surface">{error}</p>
          <Button variant="outline" className="mt-4" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<UsersIcon className="h-10 w-10" />}
          title={users.length === 0 ? "No users found" : "No users match those filters"}
          description={
            users.length === 0
              ? "The platform has no accounts yet."
              : "Try a different search term or clear the filters."
          }
          action={
            users.length === 0 ? undefined : (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("")
                  setRole("all")
                  setStatus("all")
                }}
              >
                Clear filters
              </Button>
            )
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden md:table-cell">Plan</TableHead>
              <TableHead className="hidden lg:table-cell">Keys</TableHead>
              <TableHead className="hidden lg:table-cell">Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((u) => {
              const isBusy = busyId === u._id
              const suspended = u.status !== "active" || u.isBlackListed === true
              return (
                <TableRow key={u._id}>
                  <TableCell>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-on-surface">
                        {u.username}
                      </p>
                      <p className="truncate text-xs text-secondary">{u.email}</p>
                    </div>
                  </TableCell>
                  <TableCell className="text-secondary">
                    {(u.role ?? []).join(", ") || "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant(u)}>{statusLabel(u)}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-secondary md:table-cell">
                    {u.subscriptionType ?? "—"}
                  </TableCell>
                  <TableCell className="hidden text-secondary lg:table-cell">
                    {u.apiKeyCount ?? 0}
                  </TableCell>
                  <TableCell className="hidden text-secondary lg:table-cell">
                    {formatDate(u.createdAt)}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => navigate(`/admin/users/${u._id}`)}
                        aria-label={`View ${u.username}`}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={isBusy}
                        aria-label={`${suspended ? "Activate" : "Suspend"} ${u.username}`}
                        onClick={() =>
                          void runAction(
                            u,
                            suspended ? "User activated" : "User suspended",
                            () =>
                              modifyUser(u._id, {
                                status: suspended ? "active" : "suspended",
                              })
                          )
                        }
                      >
                        {suspended ? (
                          <ShieldCheck className="h-4 w-4 text-success" />
                        ) : (
                          <ShieldOff className="h-4 w-4 text-warning" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={isBusy}
                        aria-label={`Force password reset for ${u.username}`}
                        onClick={() => setPendingReset(u)}
                      >
                        <KeyRound className="h-4 w-4" />
                      </Button>
                      {u.isDeleted && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={() =>
                            void runAction(u, "User restored", () => restoreUser(u._id))
                          }
                        >
                          Restore
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}

      <ConfirmDialog
        isOpen={pendingReset !== null}
        onClose={() => setPendingReset(null)}
        title={`Force a password reset for ${pendingReset?.username ?? "this user"}?`}
        description="The user is signed out of their sessions and must set a new password before signing in again."
        confirmText="Force reset"
        variant="warning"
        onConfirm={() => {
          if (!pendingReset) return
          void runAction(pendingReset, "Password reset forced", () =>
            forcePasswordReset(pendingReset._id)
          )
        }}
      />
    </div>
  )
}

export default AdminUsers
