import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/Input"
import { Skeleton } from "@/components/ui/Skeleton"
import { PageHeader } from "@/components/Layout/PageHeader"
import { Check, Loader2, X } from "lucide-react"
import { apiInstance } from "@/lib/axiosInstance"
import { API_ENDPOINTS, BIO_MAX_LENGTH, USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from "@/constants"
import { useAuth } from "@/contexts/AuthContext"
import { useDebounce } from "@/hooks/useDebounce"

type Availability = "idle" | "checking" | "available" | "taken" | "error"

interface AccountData {
  username: string
  email: string
  status: string
  role: string[]
  avatarUrl?: string
}

const SettingsAccount = () => {
  const { refreshUser } = useAuth()
  const [account, setAccount] = useState<AccountData | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [username, setUsername] = useState("")
  const [currentPassword, setCurrentPassword] = useState("")
  const [savingUsername, setSavingUsername] = useState(false)

  const [profile, setProfile] = useState({
    firstName: "",
    lastName: "",
    bio: "",
    city: "",
    country: "",
  })
  const [savingProfile, setSavingProfile] = useState(false)

  const debouncedUsername = useDebounce(username, 400)
  const [availability, setAvailability] = useState<Availability>("idle")

  const loadAccount = useCallback(async () => {
    setLoadError(null)
    try {
      const res = await apiInstance.get(API_ENDPOINTS.AUTH.ACCOUNT)
      const data = res.data?.data as AccountData
      setAccount(data)
      setUsername(data?.username ?? "")
      setProfile({
        firstName: "",
        lastName: "",
        bio: "",
        city: "",
        country: "",
      })
    } catch (err) {
      setLoadError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not load your account."
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadAccount()
  }, [loadAccount])

  // Only ask the server about names that differ from the current one and that
  // already satisfy the backend's username rules.
  useEffect(() => {
    const candidate = debouncedUsername.trim()
    if (!account) return
    if (candidate === account.username || candidate.length === 0) {
      setAvailability("idle")
      return
    }
    if (
      candidate.length < USERNAME_MIN_LENGTH ||
      candidate.length > USERNAME_MAX_LENGTH ||
      !/^[A-Za-z][A-Za-z0-9_-]*$/.test(candidate)
    ) {
      setAvailability("idle")
      return
    }
    let cancelled = false
    setAvailability("checking")
    apiInstance
      .get(API_ENDPOINTS.AUTH.CHECK_USERNAME, { params: { username: candidate } })
      .then((res) => {
        if (cancelled) return
        // The controller answers with a boolean payload; treat anything that is
        // not an explicit true as unavailable rather than guessing.
        const payload = res.data?.data
        const isAvailable =
          typeof payload === "boolean"
            ? payload
            : payload?.available === true || payload?.isAvailable === true
        setAvailability(isAvailable ? "available" : "taken")
      })
      .catch(() => {
        if (!cancelled) setAvailability("error")
      })
    return () => {
      cancelled = true
    }
  }, [debouncedUsername, account])

  const usernameError = useMemo(() => {
    if (availability === "taken") return "That username is already taken."
    if (availability === "error") return "Could not check availability. Try again."
    const candidate = username.trim()
    if (candidate.length === 0) return undefined
    if (candidate.length < USERNAME_MIN_LENGTH)
      return `Username must be at least ${USERNAME_MIN_LENGTH} characters.`
    if (candidate.length > USERNAME_MAX_LENGTH)
      return `Username must be at most ${USERNAME_MAX_LENGTH} characters.`
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(candidate))
      return "Start with a letter; use only letters, numbers, underscores and hyphens."
    return undefined
  }, [username, availability])

  const usernameChanged = account !== null && username.trim() !== account.username

  const saveUsername = async () => {
    if (!usernameChanged || usernameError) return
    if (!currentPassword) {
      toast.error("Enter your current password to confirm this change.")
      return
    }
    try {
      setSavingUsername(true)
      await apiInstance.patch(API_ENDPOINTS.AUTH.ACCOUNT, {
        fieldToUpdate: "username",
        newValue: username.trim(),
        password: currentPassword,
      })
      toast.success("Username updated")
      setCurrentPassword("")
      await loadAccount()
      await refreshUser()
    } catch (err) {
      toast.error(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not update your username."
      )
    } finally {
      setSavingUsername(false)
    }
  }

  const saveProfile = async () => {
    try {
      setSavingProfile(true)
      // The profile route takes the profile object itself as newValue.
      await apiInstance.patch(API_ENDPOINTS.AUTH.PROFILE_UPDATE, {
        newValue: {
          ...(profile.firstName.trim() ? { firstName: profile.firstName.trim() } : {}),
          ...(profile.lastName.trim() ? { lastName: profile.lastName.trim() } : {}),
          ...(profile.bio.trim() ? { bio: profile.bio.trim() } : {}),
          ...(profile.city.trim() ? { city: profile.city.trim() } : {}),
          ...(profile.country.trim() ? { country: profile.country.trim() } : {}),
        },
      })
      toast.success("Profile updated")
      await refreshUser()
    } catch (err) {
      toast.error(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not update your profile."
      )
    } finally {
      setSavingProfile(false)
    }
  }

  if (loading) {
    return (
      <div className="max-w-2xl space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Account" description="Your identity on Authrix." />

      {loadError && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive-container p-4">
          <p className="text-sm text-on-surface">{loadError}</p>
        </div>
      )}

      {account && (
        <>
          <section className="space-y-4 rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
            <h2 className="text-h5 font-semibold text-on-surface">Identity</h2>

            <Input label="Email" value={account.email} readOnly disabled />

            <div className="flex items-start gap-2">
              <div className="flex-1">
                <Input
                  label="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  error={usernameError}
                  hint={
                    availability === "available" ? "Username is available" : undefined
                  }
                />
              </div>
              <div className="mt-8">
                {availability === "checking" && (
                  <Loader2 className="h-4 w-4 animate-spin text-secondary" aria-hidden="true" />
                )}
                {availability === "available" && (
                  <Check className="h-4 w-4 text-success" aria-hidden="true" />
                )}
                {availability === "taken" && (
                  <X className="h-4 w-4 text-destructive" aria-hidden="true" />
                )}
              </div>
            </div>

            {usernameChanged && (
              <Input
                label="Current password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                hint="Required to confirm a username change."
              />
            )}

            <div className="flex justify-end">
              <Button
                onClick={() => void saveUsername()}
                disabled={!usernameChanged || !!usernameError || savingUsername}
              >
                {savingUsername ? "Saving…" : "Update username"}
              </Button>
            </div>

            <p className="text-sm text-secondary">
              Email changes require verifying both your current and new address with
              one-time passcodes. That flow is not exposed in this interface yet.
            </p>
          </section>

          <section className="space-y-4 rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
            <h2 className="text-h5 font-semibold text-on-surface">Profile</h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="First name"
                value={profile.firstName}
                onChange={(e) => setProfile((p) => ({ ...p, firstName: e.target.value }))}
              />
              <Input
                label="Last name"
                value={profile.lastName}
                onChange={(e) => setProfile((p) => ({ ...p, lastName: e.target.value }))}
              />
              <Input
                label="City"
                value={profile.city}
                onChange={(e) => setProfile((p) => ({ ...p, city: e.target.value }))}
              />
              <Input
                label="Country"
                value={profile.country}
                onChange={(e) => setProfile((p) => ({ ...p, country: e.target.value }))}
              />
            </div>

            <div>
              <label
                htmlFor="bio"
                className="block text-sm font-medium text-on-surface"
              >
                Bio
              </label>
              <textarea
                id="bio"
                rows={4}
                maxLength={BIO_MAX_LENGTH}
                value={profile.bio}
                onChange={(e) => setProfile((p) => ({ ...p, bio: e.target.value }))}
                className="mt-1 w-full rounded-md border border-outline bg-surface-container px-3 py-2 text-sm text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
              <p className="mt-1 text-xs text-secondary">
                {profile.bio.length}/{BIO_MAX_LENGTH} characters
              </p>
            </div>

            <div className="flex justify-end">
              <Button onClick={() => void saveProfile()} disabled={savingProfile}>
                {savingProfile ? "Saving…" : "Save profile"}
              </Button>
            </div>
            <p className="text-sm text-secondary">
              Only the fields you fill in are sent; the rest are left unchanged.
            </p>
          </section>
        </>
      )}
    </div>
  )
}

export default SettingsAccount
