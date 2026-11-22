import { useCallback, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/Badge"
import { Input } from "@/components/ui/Input"
import { Select } from "@/components/ui/Select"
import { EmptyState } from "@/components/ui/EmptyState"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { PageHeader } from "@/components/Layout/PageHeader"
import { CreditCard, PauseCircle, RotateCcw, TimerOff } from "lucide-react"
import {
  type AdminSubscriptionDoc,
  changeSubscriptionPlan,
  expireSubscription,
  getUserSubscription,
  restoreSubscription,
  serverMessage,
  suspendSubscription,
  extendSubscription,
} from "@/lib/adminApi"
import { formatDate } from "@/lib/metrics"

const PLAN_OPTIONS = [
  { value: "Free", label: "Free" },
  { value: "Basic", label: "Basic" },
  { value: "Pro", label: "Pro" },
]

/**
 * Subscriptions are read and mutated per user on the backend — there is no
 * "list every subscription" route — so this console resolves a user first.
 */
const AdminSubscriptions = () => {
  const [userId, setUserId] = useState("")
  const [resolvedId, setResolvedId] = useState<string | null>(null)
  const [subscription, setSubscription] = useState<AdminSubscriptionDoc | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [plan, setPlan] = useState("Basic")
  const [months, setMonths] = useState("1")
  const [confirmExpire, setConfirmExpire] = useState(false)

  const lookup = useCallback(async (id: string) => {
    const trimmed = id.trim()
    if (!trimmed) {
      setError("Enter the user ID whose subscription you want to manage.")
      return
    }
    setLoading(true)
    setError(null)
    try {
      const sub = await getUserSubscription(trimmed)
      setSubscription(sub)
      if (sub) setPlan(sub.subscriptionType)
      setResolvedId(trimmed)
    } catch (err) {
      setSubscription(null)
      setResolvedId(trimmed)
      setError(serverMessage(err, "Could not load that subscription."))
    } finally {
      setLoading(false)
    }
  }, [])

  const runAction = async (label: string, action: () => Promise<unknown>) => {
    if (!resolvedId) return
    setBusy(true)
    try {
      await action()
      toast.success(label)
      await lookup(resolvedId)
    } catch (err) {
      toast.error(serverMessage(err, `Could not complete: ${label}`))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscriptions"
        description="Inspect and adjust a user's plan. Actions are recorded in the admin audit log."
      />

      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault()
          void lookup(userId)
        }}
      >
        <div className="flex-1">
          <Input
            label="User ID"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="24-character MongoDB ObjectId"
            hint="Copy a user ID from the Users page."
          />
        </div>
        <Button type="submit" disabled={loading}>
          {loading ? "Loading…" : "Load subscription"}
        </Button>
      </form>

      {error && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive-container p-6">
          <p className="text-sm text-on-surface">{error}</p>
        </div>
      )}

      {resolvedId === null ? (
        <EmptyState
          icon={<CreditCard className="h-10 w-10" />}
          title="Resolve a user to manage their subscription"
          description="Subscriptions are read and changed per user, so enter a user ID above."
        />
      ) : !subscription ? (
        <EmptyState
          icon={<CreditCard className="h-10 w-10" />}
          title="No subscription record"
          description={`User ${resolvedId} has no subscription on file.`}
        />
      ) : (
        <>
          <section className="space-y-4 rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-h4 font-semibold text-on-surface">
                {subscription.subscriptionType}
              </h2>
              <Badge
                variant={
                  subscription.subscriptionStatus === "Active"
                    ? "active"
                    : subscription.subscriptionStatus === "Suspended"
                      ? "suspended"
                      : "revoked"
                }
              >
                {subscription.subscriptionStatus}
              </Badge>
              {subscription.autoRenew && <Badge variant="neutral">auto-renew</Badge>}
            </div>

            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs uppercase tracking-wide text-secondary">Amount</dt>
                <dd className="mt-1 text-sm text-on-surface">
                  {subscription.subscriptionAmount}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-secondary">
                  Renews / ends
                </dt>
                <dd className="mt-1 text-sm text-on-surface">
                  {formatDate(subscription.subscriptionEndDate)}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-secondary">
                  Last payment
                </dt>
                <dd className="mt-1 text-sm text-on-surface">
                  {subscription.paymentStatus ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-secondary">
                  Subscribed at
                </dt>
                <dd className="mt-1 text-sm text-on-surface">
                  {formatDate(subscription.lastSubscribedAt)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="space-y-4 rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
            <h2 className="text-h5 font-semibold text-on-surface">Change plan</h2>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <Select
                label="Plan"
                value={plan}
                onValueChange={setPlan}
                options={PLAN_OPTIONS}
                className="sm:w-48"
              />
              <Button
                disabled={busy}
                onClick={() =>
                  void runAction("Plan changed", () =>
                    changeSubscriptionPlan(
                      resolvedId,
                      plan as "Free" | "Basic" | "Pro"
                    )
                  )
                }
              >
                Apply plan
              </Button>
            </div>
          </section>

          <section className="space-y-4 rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
            <h2 className="text-h5 font-semibold text-on-surface">Term and status</h2>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <Input
                label="Extend by (months)"
                type="number"
                min={1}
                value={months}
                onChange={(e) => setMonths(e.target.value)}
                className="sm:w-48"
              />
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void runAction("Term extended", () =>
                    extendSubscription(resolvedId, Number(months))
                  )
                }
              >
                Extend term
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void runAction("Subscription suspended", () =>
                    suspendSubscription(resolvedId, "Suspended by site administrator")
                  )
                }
              >
                <PauseCircle className="h-4 w-4" /> Suspend
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void runAction("Subscription restored", () =>
                    restoreSubscription(resolvedId)
                  )
                }
              >
                <RotateCcw className="h-4 w-4" /> Restore
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() => setConfirmExpire(true)}
              >
                <TimerOff className="h-4 w-4" /> Expire now
              </Button>
            </div>
          </section>
        </>
      )}

      <ConfirmDialog
        isOpen={confirmExpire}
        onClose={() => setConfirmExpire(false)}
        title="Expire this subscription now?"
        description="The user loses paid entitlements immediately. Use Restore to reverse it."
        confirmText="Expire now"
        onConfirm={() => {
          if (!resolvedId) return
          void runAction("Subscription expired", () =>
            expireSubscription(resolvedId, "Expired by site administrator")
          )
        }}
      />
    </div>
  )
}

export default AdminSubscriptions
