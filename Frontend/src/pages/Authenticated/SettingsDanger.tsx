import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/Input"
import { Modal } from "@/components/ui/Modal"
import { PageHeader } from "@/components/Layout/PageHeader"
import { apiInstance } from "@/lib/axiosInstance"
import { API_ENDPOINTS } from "@/constants"
import { authStore } from "@/lib/zustandStore"

const SettingsDanger = () => {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [deleting, setDeleting] = useState(false)

  const handleDelete = async () => {
    if (!email.trim() || !password) {
      toast.error("Enter your email and password to confirm.")
      return
    }
    try {
      setDeleting(true)
      await apiInstance.delete(API_ENDPOINTS.AUTH.ACCOUNT, {
        data: { email: email.trim(), password },
      })
      toast.success(
        "Account scheduled for deletion. You can recover it by signing in again."
      )
      setOpen(false)
      authStore.getState().setAuthenticated(false)
      authStore.getState().setUser(null)
      navigate("/login", { replace: true })
    } catch (err) {
      toast.error(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not delete your account."
      )
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="Danger zone"
        description="Irreversible actions for your account."
      />

      <section className="space-y-4 rounded-lg border border-destructive/40 bg-destructive-container p-6">
        <h2 className="text-h5 font-semibold text-on-surface">Delete account</h2>
        <p className="text-sm text-secondary">
          This deletes your account, your API keys and the data attached to them.
          Your email address becomes recoverable rather than immediately reusable:
          signing in again starts the account-recovery procedure.
        </p>
        <Button variant="destructive" onClick={() => setOpen(true)}>
          Delete account
        </Button>
      </section>

      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Delete your account?"
        description="Confirm with your email and password. This cannot be undone from the dashboard."
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
          <Input
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void handleDelete()} disabled={deleting}>
              {deleting ? "Deleting…" : "Delete account"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default SettingsDanger
