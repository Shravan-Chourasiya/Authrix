import { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Modal } from "@/components/ui/Modal"
import { Skeleton } from "@/components/ui/Skeleton"
import { EmptyState } from "@/components/ui/EmptyState"
import { SearchInput } from "@/components/ui/SearchInput"
import { Select } from "@/components/ui/Select"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { PageHeader } from "@/components/Layout/PageHeader"
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table"
import { Key, Plus, RefreshCw } from "lucide-react"
import type { ApiKey } from "@/types"
import { apiInstance } from "@/lib/axiosInstance"
import { API_ENDPOINTS } from "@/constants"
import { KeyTableRow } from "@/components/Authenticated/KeyTableRow"
import ApiKeyCreationForm from "@/components/auth/ApiKeyCreationForm"

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "revoked", label: "Revoked" },
  { value: "expired", label: "Expired" },
  { value: "blacklisted", label: "Blacklisted" },
]

const Keys = () => {
  const navigate = useNavigate()
  const [keys, setKeys] = useState<ApiKey[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<ApiKey | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("all")

  const loadKeys = useCallback(async () => {
    setLoadError(null)
    try {
      const res = await apiInstance.get(API_ENDPOINTS.APIKEY.LIST)
      setKeys(Array.isArray(res.data?.data) ? (res.data.data as ApiKey[]) : [])
    } catch (err) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not load your API keys."
      setLoadError(message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadKeys()
  }, [loadKeys])

  const handleView = useCallback(
    (id: string) => navigate(`/keys/${id}`),
    [navigate]
  )

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      await apiInstance.delete(API_ENDPOINTS.APIKEY.remove(pendingDelete._id))
      setKeys((prev) => prev.filter((k) => k._id !== pendingDelete._id))
      toast.success(`Deleted ${pendingDelete.name}`)
      setPendingDelete(null)
    } catch (err) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not delete the API key."
      toast.error(message)
    } finally {
      setDeleting(false)
    }
  }

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return keys.filter((k) => {
      if (status !== "all" && k.keyStatus !== status) return false
      if (!term) return true
      return (
        k.name.toLowerCase().includes(term) ||
        (k.description ?? "").toLowerCase().includes(term)
      )
    })
  }, [keys, search, status])

  const createButton = (
    <Button onClick={() => setIsCreateOpen(true)}>
      <Plus className="h-4 w-4" /> Create key
    </Button>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="API keys"
        description="Keys authenticate your services against Authrix. Each key carries its own scopes and IP allow-list."
        actions={createButton}
      />

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive-container p-6"
        >
          <p className="text-sm text-on-surface">{loadError}</p>
          <Button variant="outline" className="mt-4" onClick={() => void loadKeys()}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        </div>
      ) : keys.length === 0 ? (
        <EmptyState
          icon={<Key className="h-10 w-10" />}
          title="Create your first API key"
          description="API keys let your services authenticate against Authrix. Create one to start integrating."
          action={createButton}
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput
              label="Search API keys by name"
              value={search}
              onChange={setSearch}
              placeholder="Search keys by name"
            />
            <Select
              value={status}
              onValueChange={setStatus}
              options={STATUS_OPTIONS}
              aria-label="Filter by status"
              className="sm:w-48"
            />
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={<Key className="h-10 w-10" />}
              title="No keys match those filters"
              description="Try a different search term or clear the status filter."
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("")
                    setStatus("all")
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Key</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden sm:table-cell">Environment</TableHead>
                  <TableHead className="hidden md:table-cell">Created</TableHead>
                  <TableHead className="hidden lg:table-cell">Last used</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((k) => (
                  <KeyTableRow
                    key={k._id}
                    apiKey={k}
                    onView={handleView}
                    onDelete={setPendingDelete}
                  />
                ))}
              </TableBody>
            </Table>
          )}
        </>
      )}

      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Create API key"
        description="Choose the scopes this key needs. You will see the key once."
        size="lg"
      >
        <ApiKeyCreationForm
          onClose={() => setIsCreateOpen(false)}
          onSuccess={() => void loadKeys()}
        />
      </Modal>

      <ConfirmDialog
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title={`Delete ${pendingDelete?.name ?? "this key"}?`}
        description="Services using this key will start receiving rejections immediately. This cannot be undone."
        confirmText={deleting ? "Deleting…" : "Delete key"}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  )
}

export default Keys
