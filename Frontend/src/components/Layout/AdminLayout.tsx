import * as React from "react"
import { Link, NavLink, useLocation } from "react-router-dom"
import { cn } from "@/lib/utils"
import { useAuth } from "@/contexts/AuthContext"
import {
  Shield,
  Users,
  Key,
  CreditCard,
  Activity,
  FileText,
  AlertTriangle,
  ArrowLeft,
  Menu,
  X,
  LogOut,
} from "lucide-react"
import { ThemeToggle } from "@/components/ui/ThemeToggle"

const NAV_ITEMS = [
  { label: "Users", href: "/admin/users", icon: Users },
  { label: "API keys", href: "/admin/keys", icon: Key },
  { label: "Subscriptions", href: "/admin/subscriptions", icon: CreditCard },
  { label: "Metrics", href: "/admin/metrics", icon: Activity },
  { label: "Audit logs", href: "/admin/audit-logs", icon: FileText },
  { label: "Security events", href: "/admin/security-events", icon: AlertTriangle },
]

const SidebarBody = ({ onNavigate }: { onNavigate?: () => void }) => {
  const { logout } = useAuth()
  const location = useLocation()

  return (
    <>
      <div className="flex h-16 items-center gap-2 px-5">
        <Shield className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <span className="text-h5 font-semibold text-on-surface">Admin</span>
      </div>

      <nav aria-label="Site administration" className="flex-1 space-y-1 px-3 py-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const active = location.pathname.startsWith(item.href)
          return (
            <NavLink
              key={item.href}
              to={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-primary/10 text-primary"
                  : "text-secondary hover:bg-surface-container hover:text-on-surface"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {item.label}
            </NavLink>
          )
        })}
      </nav>

      <div className="space-y-1 border-t border-outline-variant p-3">
        <div className="flex items-center gap-1">
          <Link
            to="/dashboard"
            onClick={onNavigate}
            className="flex flex-1 items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-secondary transition-colors hover:bg-surface-container hover:text-on-surface"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            Back to app
          </Link>
          <ThemeToggle className="shrink-0" />
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-secondary transition-colors hover:bg-surface-container hover:text-on-surface"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          Sign out
        </button>
      </div>
    </>
  )
}

const AdminLayout = ({ children }: { children: React.ReactNode }) => {
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const location = useLocation()

  React.useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  React.useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false)
    }
    document.addEventListener("keydown", onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = previous
    }
  }, [mobileOpen])

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-outline-variant bg-surface-container-lowest lg:flex">
        <SidebarBody />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-scrim"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Site administration navigation"
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-outline-variant bg-surface-container-lowest"
          >
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 rounded-md p-1.5 text-secondary hover:bg-surface-container hover:text-on-surface"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarBody onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center gap-3 border-b border-outline-variant px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            aria-expanded={mobileOpen}
            className="rounded-md border border-outline-variant p-2 text-secondary hover:text-on-surface"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="text-h5 font-semibold text-on-surface">Admin</span>
        </header>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  )
}

export { AdminLayout }
