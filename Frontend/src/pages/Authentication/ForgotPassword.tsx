import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/Input"
import { AuthLayout } from "@/components/Layout/AuthLayout"
import { apiInstance } from "@/lib/axiosInstance"
import { API_ENDPOINTS } from "@/constants"

const ForgotPassword = () => {
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const address = email.trim()
    if (!address) {
      setError("Enter the email address for your account.")
      return
    }
    try {
      setLoading(true)
      await apiInstance.post(API_ENDPOINTS.AUTH.FORGOT_PASSWORD, { email: address })
      toast.success("We sent a verification code to that address.")
      navigate("/reset-password", { state: { email: address } })
    } catch (err) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not start the password reset."
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      title="Reset your password"
      description="We will email you a code to confirm it is really you."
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

        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive-container p-3 text-sm text-on-surface"
          >
            {error}
          </p>
        )}

        <Button type="submit" disabled={loading} className="w-full">
          {loading ? "Sending…" : "Send verification code"}
        </Button>
      </form>
    </AuthLayout>
  )
}

export default ForgotPassword

export { ForgotPassword }
