import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/Badge"
import { StatCard } from "@/components/ui/StatCard"
import { Skeleton } from "@/components/ui/Skeleton"
import { PageHeader } from "@/components/Layout/PageHeader"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table"
import { ArrowLeft, CreditCard, KeyRound, Mail, ShieldAlert } from "lucide-react"
import {
  type AdminApiKeyDoc,
  type AdminSubscriptionDoc,
  type AdminUserDoc,
  forcePasswordReset,
  getUserById,
  getUserSubscription,
  listUserApiKeys,
  modifyUser,
  restoreUser,
  serverMessage,
} from "@/lib/adminApi"
import { formatDate, formatDateTime } from "@/lib/metrics"

const statusVariant = (
  doc: AdminApiKeyDoc
): "active" | "revoked" | "pending" => {
  if (doc.keyStatus === "active") return "active"
  if (doc.keyStatus === "expired") return "pending"
  return "revoked"
}

const AdminUserDetail = () => {
  const { userId } = useParams<{ userId: string }>()
  const navigate = useNavigate()

  const [user, setUser] = useState<AdminUserDoc | null>(null)
  const [keys, setKeys] = useState<AdminApiKeyDoc[]>([])
  const [subscription, setSubscription] = useState<AdminSubscriptionDoc | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!userId) return
    setError(null)
    setLoading(true)
    try {
      const userResult = await getUserById(userId)
      setUser(userResult)
      if (!userResult) {
        setError("That user does not exist.")
        return
      }
      // Keys and subscription are separate resources; a missing subscription is
      // a normal state for free accounts rather than an error.
      const [keysResult, subscriptionResult] = await Promise.allSettled([
        listUserApiKeys(userId),
        getUserSubscription(userId),
      ])
      setKeys(keysResult.status === "fulfilled" ? keysResult.value : [])
      setSubscription(
        subscriptionResult.status === "fulfilled" ? subscriptionResult.value : null
      )
    } catch (err) {
      setError(serverMessage(err, "Could not load this user."))
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])

  const runAction = async (label: string, action: () => Promise<unknown>) => {
    if (!userId) return
    setBusy(true)
    try {
      await action()
      toast.success(label)
      await load()
    } catch (err) {
      toast.error(serverMessage(err, `Could not complete: ${label}`))
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (error || !user) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" size="sm" onClick={() => navigate("/admin/users")}>
          <ArrowLeft className="h-4 w-4" /> Back to users
        </Button>
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive-container p-6">
          <p className="text-sm text-on-surface">{error ?? "User not found."}</p>
        </div>
      </div>
    )
  }

  const suspended = user.status !== "active"

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => navigate("/admin/users")}>
        <ArrowLeft className="h-4 w-4" /> Back to users
      </Button>

      <PageHeader
        title={user.username}
        description={user.email}
        meta={
          <>
            <Badge
              variant={
                user.isDeleted || user.isBlackListed
                  ? "revoked"
                  : suspended
                    ? "suspended"
                    : "active"
              }
            >
              {user.isDeleted
                ? "deleted"
                : user.isBlackListed
                  ? "blacklisted"
                  : user.status}
            </Badge>
            <Badge variant="neutral">{(user.role ?? []).join(", ") || "no role"}</Badge>
            {user.isVerified === false && <Badge variant="pending">unverified</Badge>}
          </>
        }
        actions={
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void runAction(suspended ? "User activated" : "User suspended", () =>
                  modifyUser(user._id, { status: suspended ? "active" : "suspended" })
                )
              }
            >
              {suspended ? "Activate user" : "Suspend user"}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void runAction("Password reset forced", () =>
                  forcePasswordReset(user._id)
                )
              }
            >
              Force password reset
            </Button>
            {user.isDeleted && (
              <Button
                disabled={busy}
                onClick={() =>
                  void runAction("User restored", () => restoreUser(user._id))
                }
              >
                Restore account
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<Mail className="h-5 w-5" />} value={user.email} label="Email" />
        <StatCard
          icon={<KeyRound className="h-5 w-5" />}
          value={user.apiKeyCount ?? keys.length}
          label="API keys"
        />
        <StatCard
          icon={<CreditCard className="h-5 w-5" />}
          value={user.subscriptionType ?? "—"}
          label="Plan"
        />
        <StatCard
          icon={<ShieldAlert className="h-5 w-5" />}
          value={formatDate(user.createdAt)}
          label="Created"
        />
      </div>

      <section className="space-y-4 rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
        <h2 className="text-h4 font-semibold text-on-surface">API keys</h2>
        {keys.length === 0 ? (
          <p className="text-sm text-secondary">This user has no API keys.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Key</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Environment</TableHead>
                <TableHead className="hidden md:table-cell">Last used</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {keys.map((k) => (
                <TableRow key={k._id}>
                  <TableCell className="font-medium text-on-surface">{k.name}</TableCell>
                  <TableCell>
                    <code className="text-code text-secondary">
                      {k.keyPrefix}••••{k.keyHint}
                    </code>
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant(k)}>{k.keyStatus}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-secondary sm:table-cell">
                    {k.environment}
                  </TableCell>
                  <TableCell className="hidden text-secondary md:table-cell">
                    {formatDateTime(k.lastUsedAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <Button variant="outline" asChild>
          <Link to="/admin/keys">Open the key console for actions</Link>
        </Button>
      </section>

      <section className="space-y-4 rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
        <h2 className="text-h4 font-semibold text-on-surface">Subscription</h2>
        {!subscription ? (
          <p className="text-sm text-secondary">
            No subscription record exists for this user.
          </p>
        ) : (
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs uppercase tracking-wide text-secondary">Plan</dt>
              <dd className="mt-1 text-sm text-on-surface">
                {subscription.subscriptionType}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-secondary">Status</dt>
              <dd className="mt-1 text-sm text-on-surface">
                {subscription.subscriptionStatus}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-secondary">Renews</dt>
              <dd className="mt-1 text-sm text-on-surface">
                {formatDate(subscription.subscriptionEndDate)}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-secondary">
                Auto-renew
              </dt>
              <dd className="mt-1 text-sm text-on-surface">
                {subscription.autoRenew ? "On" : "Off"}
              </dd>
            </div>
          </dl>
        )}
        <Button variant="outline" asChild>
          <Link to="/admin/subscriptions">Open the subscription console</Link>
        </Button>
      </section>
    </div>
  )
}

export default AdminUserDetail
