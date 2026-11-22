import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/Input"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { PageHeader } from "@/components/Layout/PageHeader"
import { apiInstance } from "@/lib/axiosInstance"
import { API_ENDPOINTS } from "@/constants"

const CODE_PATTERN = /^\d{6}$/

const SettingsSecurity = () => {
  const [qrCode, setQrCode] = useState<string | null>(null)
  const [setupCode, setSetupCode] = useState("")
  const [enabling, setEnabling] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const [disableOpen, setDisableOpen] = useState(false)
  const [disableCode, setDisableCode] = useState("")
  const [disabling, setDisabling] = useState(false)

  const beginSetup = async () => {
    try {
      setEnabling(true)
      const res = await apiInstance.post(API_ENDPOINTS.AUTH.TWO_FA_ENABLE)
      const dataUrl = res.data?.data?.qrCodeDataURL
      if (!dataUrl) {
        toast.error("The server did not return a QR code. Try again.")
        return
      }
      setQrCode(dataUrl)
    } catch (err) {
      toast.error(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not start two-factor setup."
      )
    } finally {
      setEnabling(false)
    }
  }

  const confirmSetup = async () => {
    if (!CODE_PATTERN.test(setupCode)) {
      toast.error("Enter the 6-digit code from your authenticator app.")
      return
    }
    try {
      setConfirming(true)
      await apiInstance.post(API_ENDPOINTS.AUTH.TWO_FA_CONFIRM, {
        token: setupCode,
      })
      toast.success("Two-factor authentication is now enabled")
      setQrCode(null)
      setSetupCode("")
    } catch (err) {
      toast.error(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "That code was not accepted."
      )
    } finally {
      setConfirming(false)
    }
  }

  const confirmDisable = async () => {
    if (!CODE_PATTERN.test(disableCode)) {
      toast.error("Enter the 6-digit code from your authenticator app.")
      return
    }
    try {
      setDisabling(true)
      await apiInstance.post(API_ENDPOINTS.AUTH.TWO_FA_DISABLE, {
        token: disableCode,
      })
      toast.success("Two-factor authentication disabled")
      setDisableCode("")
      setDisableOpen(false)
    } catch (err) {
      toast.error(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not disable two-factor authentication."
      )
    } finally {
      setDisabling(false)
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="Security"
        description="Protect your account with an authenticator app."
      />

      <section className="space-y-4 rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
        <h2 className="text-h5 font-semibold text-on-surface">
          Two-factor authentication
        </h2>
        <p className="text-sm text-secondary">
          When enabled, signing in requires a 6-digit code from your authenticator
          app in addition to your password.
        </p>

        <div className="rounded-md border border-outline-variant bg-surface-container p-3">
          <p className="text-sm text-secondary">
            The API does not currently return your 2FA state, so this page cannot
            show whether it is already switched on. Use the actions below to set it
            up or turn it off.
          </p>
        </div>

        {qrCode === null ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void beginSetup()} disabled={enabling}>
              {enabling ? "Preparing…" : "Set up 2FA"}
            </Button>
            <Button variant="outline" onClick={() => setDisableOpen(true)}>
              Turn off 2FA
            </Button>
          </div>
        ) : (
          <div className="space-y-4 rounded-md border border-outline-variant bg-surface-container p-4">
            <p className="text-sm text-on-surface">
              Scan this QR code with your authenticator app, then enter the code it
              shows.
            </p>
            <img
              src={qrCode}
              alt="Two-factor authentication QR code"
              className="h-40 w-40 rounded-lg border border-outline-variant bg-white p-2"
            />
            <div className="max-w-xs">
              <Input
                label="6-digit code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={setupCode}
                onChange={(e) => setSetupCode(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void confirmSetup()} disabled={confirming}>
                {confirming ? "Confirming…" : "Confirm and enable"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setQrCode(null)
                  setSetupCode("")
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </section>

      <ConfirmDialog
        isOpen={disableOpen}
        onClose={() => setDisableOpen(false)}
        title="Turn off two-factor authentication?"
        description="Enter the current 6-digit code from your authenticator app to confirm."
        confirmText={disabling ? "Disabling…" : "Turn off 2FA"}
        onConfirm={() => void confirmDisable()}
      >
        <Input
          label="6-digit code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={disableCode}
          onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, ""))}
        />
      </ConfirmDialog>
    </div>
  )
}

export default SettingsSecurity
