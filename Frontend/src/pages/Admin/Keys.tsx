import { useCallback, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/Badge"
import { Input } from "@/components/ui/Input"
import { Skeleton } from "@/components/ui/Skeleton"
import { EmptyState } from "@/components/ui/EmptyState"
import { Modal } from "@/components/ui/Modal"
import { PageHeader } from "@/components/Layout/PageHeader"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table"
import { KeyRound, RotateCcw, ShieldOff, Trash2 } from "lucide-react"
import {
  type AdminApiKeyDoc,
  blacklistApiKey,
  deleteApiKey,
  listUserApiKeys,
  restoreApiKey,
  revokeApiKey,
  serverMessage,
} from "@/lib/adminApi"
import { formatDateTime } from "@/lib/metrics"

/**
 * The backend does not expose a global "all keys" listing to site admins — keys
 * are read per owner. This console therefore resolves a user first, then shows
 * that user's keys with the administrative actions available on them.
 */
const AdminKeys = () => {
  const [userId, setUserId] = useState("")
  const [lookedUpId, setLookedUpId] = useState<string | null>(null)
  const [keys, setKeys] = useState<AdminApiKeyDoc[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<AdminApiKeyDoc | null>(null)

  const lookup = useCallback(async (id: string) => {
    const trimmed = id.trim()
    if (!trimmed) {
      setError("Enter the user ID that owns the keys you want to inspect.")
      return
    }
    setLoading(true)
    setError(null)
    try {
      setKeys(await listUserApiKeys(trimmed))
      setLookedUpId(trimmed)
    } catch (err) {
      setKeys([])
      setLookedUpId(trimmed)
      setError(serverMessage(err, "Could not load keys for that user."))
    } finally {
      setLoading(false)
    }
  }, [])

  const runAction = async (
    key: AdminApiKeyDoc,
    label: string,
    action: () => Promise<unknown>
  ) => {
    setBusyKeyId(key._id)
    try {
      await action()
      toast.success(`${label} — ${key.name}`)
      if (lookedUpId) await lookup(lookedUpId)
    } catch (err) {
      toast.error(serverMessage(err, `Could not complete: ${label}`))
    } finally {
      setBusyKeyId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="API keys"
        description="Administrative key controls. Keys are stored per owner, so resolve a user first."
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
            label="Owner user ID"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="24-character MongoDB ObjectId"
            hint="Copy a user ID from the Users page."
          />
        </div>
        <Button type="submit" disabled={loading}>
          {loading ? "Loading…" : "Load keys"}
        </Button>
      </form>

      {loading ? (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive-container p-6">
          <p className="text-sm text-on-surface">{error}</p>
        </div>
      ) : lookedUpId === null ? (
        <EmptyState
          icon={<KeyRound className="h-10 w-10" />}
          title="Resolve a user to inspect their keys"
          description="The admin API reads API keys by owner, so enter a user ID above to continue."
        />
      ) : keys.length === 0 ? (
        <EmptyState
          icon={<KeyRound className="h-10 w-10" />}
          title="No keys for this user"
          description={`User ${lookedUpId} has no API keys on record.`}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Key</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden md:table-cell">Environment</TableHead>
              <TableHead className="hidden lg:table-cell">Last used</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {keys.map((k) => {
              const busy = busyKeyId === k._id
              const revoked = k.keyStatus === "revoked" || k.keyStatus === "blacklisted"
              return (
                <TableRow key={k._id}>
                  <TableCell className="font-medium text-on-surface">{k.name}</TableCell>
                  <TableCell>
                    <code className="text-code text-secondary">
                      {k.keyPrefix}••••{k.keyHint}
                    </code>
                  </TableCell>
                  <TableCell>
                    <Badge variant={k.keyStatus === "active" ? "active" : "revoked"}>
                      {k.keyStatus}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden text-secondary md:table-cell">
                    {k.environment}
                  </TableCell>
                  <TableCell className="hidden text-secondary lg:table-cell">
                    {formatDateTime(k.lastUsedAt)}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {revoked ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={busy}
                          aria-label={`Restore ${k.name}`}
                          onClick={() =>
                            void runAction(k, "API key restored", () =>
                              restoreApiKey(k._id)
                            )
                          }
                        >
                          <RotateCcw className="h-4 w-4" />
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={busy}
                          aria-label={`Revoke ${k.name}`}
                          onClick={() =>
                            void runAction(k, "API key revoked", () => revokeApiKey(k._id))
                          }
                        >
                          <ShieldOff className="h-4 w-4 text-warning" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy}
                        aria-label={`Blacklist ${k.name}`}
                        onClick={() =>
                          void runAction(k, "API key blacklisted", () =>
                            blacklistApiKey(k._id, "Blacklisted by site administrator")
                          )
                        }
                      >
                        <ShieldOff className="h-4 w-4 text-destructive" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy}
                        aria-label={`Delete ${k.name}`}
                        onClick={() => setPendingDelete(k)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}

      <Modal
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title={`Delete ${pendingDelete?.name ?? "this key"}?`}
        description="This permanently removes the key record. Consider revoking instead if you only need to stop its use."
        size="sm"
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setPendingDelete(null)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              if (!pendingDelete) return
              const key = pendingDelete
              setPendingDelete(null)
              void runAction(key, "API key deleted", () => deleteApiKey(key._id))
            }}
          >
            Delete key
          </Button>
        </div>
      </Modal>
    </div>
  )
}

export default AdminKeys
