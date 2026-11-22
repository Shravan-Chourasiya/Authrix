import { useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { OTPInput } from "@/components/ui/OTPInput"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/Input"
import { AuthLayout } from "@/components/Layout/AuthLayout"
import { apiInstance } from "@/lib/axiosInstance"
import {
  API_ENDPOINTS,
  AUTH_OTP_PURPOSES,
  PASSWORD_MIN_LENGTH,
} from "@/constants"

type Step = "verify" | "password"

/**
 * Password reset is a two-step contract:
 *   1. POST /auth/otp/verify?purpose=fr-pa  { otp, email } -> { userId, userEmail }
 *   2. POST /auth/password/forgot/reset     { userId, userEmail, newPassword }
 * The userId is only obtainable from step 1, so the steps cannot be split across
 * separate page loads without losing it.
 */
const ResetPassword = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const stateEmail = (location.state as { email?: string } | null)?.email ?? ""

  const [step, setStep] = useState<Step>("verify")
  const [email, setEmail] = useState(stateEmail)
  const [code, setCode] = useState("")
  const [userId, setUserId] = useState<string | null>(null)
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!email.trim()) {
      setError("Enter the email address for your account.")
      return
    }
    if (code.length !== 6) {
      setError("Enter the 6-digit code.")
      return
    }
    try {
      setLoading(true)
      const res = await apiInstance.post(
        API_ENDPOINTS.AUTH.VERIFY_OTP,
        { otp: code, email: email.trim() },
        { params: { purpose: AUTH_OTP_PURPOSES.FORGOT_PASSWORD } }
      )
      const returnedId = res.data?.data?.userId
      if (!returnedId) {
        setError(
          "The server verified the code but did not return a reset handle. Restart the reset flow."
        )
        return
      }
      setUserId(String(returnedId))
      setStep("password")
    } catch (err) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "That code was not accepted."
      )
    } finally {
      setLoading(false)
    }
  }

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password.length < PASSWORD_MIN_LENGTH) {
      setError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters.`)
      return
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match")
      return
    }
    if (!userId) {
      setError("Restart the reset flow — the verification step is incomplete.")
      return
    }
    try {
      setLoading(true)
      await apiInstance.post(API_ENDPOINTS.AUTH.RESET_PASSWORD, {
        userId,
        userEmail: email.trim(),
        newPassword: password,
      })
      toast.success("Password reset. You can sign in now.")
      navigate("/login", { replace: true })
    } catch (err) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not reset your password."
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      title={step === "verify" ? "Enter your reset code" : "Choose a new password"}
      description={
        step === "verify"
          ? "We emailed you a 6-digit code to confirm this reset."
          : "This replaces your current password immediately."
      }
      footer={
        <Link to="/login" className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      }
    >
      {step === "verify" ? (
        <form onSubmit={handleVerify} className="space-y-5" noValidate>
          <Input
            type="email"
            label="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            required
          />

          <div>
            <span className="block text-sm font-medium text-on-surface">
              Reset code
            </span>
            <div className="mt-2 flex justify-center">
              <OTPInput value={code} onChange={setCode} length={6} />
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive-container p-3 text-sm text-on-surface"
            >
              {error}
            </p>
          )}

          <Button
            type="submit"
            disabled={loading || code.length !== 6}
            className="w-full"
          >
            {loading ? "Verifying…" : "Verify code"}
          </Button>
        </form>
      ) : (
        <form onSubmit={handleReset} className="space-y-5" noValidate>
          <Input
            type="password"
            label="New password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
            required
          />
          <Input
            type="password"
            label="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            required
          />

          {error && (
            <p
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive-container p-3 text-sm text-on-surface"
            >
              {error}
            </p>
          )}

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Resetting…" : "Reset password"}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}

export default ResetPassword

export { ResetPassword }
