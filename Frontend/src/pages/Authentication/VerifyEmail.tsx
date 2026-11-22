import { useEffect, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { OTPInput } from "@/components/ui/OTPInput"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/Input"
import { AuthLayout } from "@/components/Layout/AuthLayout"
import { apiInstance } from "@/lib/axiosInstance"
import { API_ENDPOINTS, AUTH_OTP_PURPOSES } from "@/constants"

const RESEND_COOLDOWN_SECONDS = 30

const VerifyEmail = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const stateEmail = (location.state as { email?: string } | null)?.email ?? ""

  const [email, setEmail] = useState(stateEmail)
  const [code, setCode] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN_SECONDS)
  const [resending, setResending] = useState(false)

  // Derived rather than stored, so the effect below only owns the timer.
  const canResend = countdown <= 0

  useEffect(() => {
    if (countdown <= 0) return
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000)
    return () => clearTimeout(timer)
  }, [countdown])

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (code.length !== 6) {
      setError("Enter the 6-digit code.")
      return
    }
    if (!email.trim()) {
      setError("Enter the email address you registered with.")
      return
    }
    try {
      setLoading(true)
      await apiInstance.post(
        API_ENDPOINTS.AUTH.VERIFY_OTP,
        { otp: code, email: email.trim() },
        { params: { purpose: AUTH_OTP_PURPOSES.VERIFY_EMAIL_REGISTER } }
      )
      toast.success("Email verified. You can sign in now.")
      navigate("/login", { replace: true })
    } catch (err) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "That code was not accepted."
      )
    } finally {
      setLoading(false)
    }
  }

  const handleResend = async () => {
    if (!email.trim()) {
      setError("Enter the email address you registered with.")
      return
    }
    setError(null)
    try {
      setResending(true)
      await apiInstance.post(
        API_ENDPOINTS.AUTH.RESEND_OTP,
        { email: email.trim() },
        { params: { purpose: AUTH_OTP_PURPOSES.VERIFY_EMAIL_REGISTER } }
      )
      toast.success("A new code is on its way.")
      setCountdown(RESEND_COOLDOWN_SECONDS)
      setCode("")
    } catch (err) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not resend the code."
      )
    } finally {
      setResending(false)
    }
  }

  return (
    <AuthLayout
      title="Verify your email"
      description="Enter the 6-digit code we emailed you to activate your account."
      footer={
        <Link to="/login" className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={handleVerify} className="space-y-5" noValidate>
        <Input
          type="email"
          label="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="jane@company.com"
          autoComplete="email"
          required
        />

        <div>
          <span className="block text-sm font-medium text-on-surface">
            Verification code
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

        <Button type="submit" disabled={loading || code.length !== 6} className="w-full">
          {loading ? "Verifying…" : "Verify email"}
        </Button>
      </form>

      <div className="mt-6 text-center">
        {canResend ? (
          <button
            type="button"
            onClick={() => void handleResend()}
            disabled={resending}
            className="text-sm font-medium text-primary hover:underline disabled:opacity-50"
          >
            {resending ? "Sending…" : "Resend code"}
          </button>
        ) : (
          <p className="text-sm text-secondary">
            Resend in <span className="font-medium text-on-surface">{countdown}s</span>
          </p>
        )}
      </div>
    </AuthLayout>
  )
}

export default VerifyEmail
