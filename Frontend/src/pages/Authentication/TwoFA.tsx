import { useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { OTPInput } from "@/components/ui/OTPInput"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/Input"
import { AuthLayout } from "@/components/Layout/AuthLayout"
import { apiInstance } from "@/lib/axiosInstance"
import { API_ENDPOINTS } from "@/constants"
import { useAuth } from "@/contexts/AuthContext"

const TwoFA = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const { refreshUser } = useAuth()
  const stateEmail = (location.state as { email?: string } | null)?.email ?? ""

  const [email, setEmail] = useState(stateEmail)
  const [code, setCode] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (code.length !== 6) {
      setError("Enter the 6-digit code.")
      return
    }
    if (!email.trim()) {
      setError("Enter the email address for this account.")
      return
    }
    try {
      setLoading(true)
      // Verifying promotes the temp token issued at the password step into a
      // full session, so the client can then load the account.
      await apiInstance.post(API_ENDPOINTS.AUTH.TWO_FA_VERIFY, {
        email: email.trim(),
        token: code,
      })
      await refreshUser()
      toast.success("Signed in")
      navigate("/dashboard", { replace: true })
    } catch (err) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "That code was not accepted."
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      title="Two-factor authentication"
      description="Enter the 6-digit code from your authenticator app to finish signing in."
      footer={
        <Link to="/login" className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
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
            Authentication code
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
          {loading ? "Verifying…" : "Verify and sign in"}
        </Button>
      </form>
    </AuthLayout>
  )
}

export default TwoFA
