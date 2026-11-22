import * as React from "react"
import { Link, NavLink, useLocation } from "react-router-dom"
import { cn } from "@/lib/utils"
import { useAuth } from "@/contexts/AuthContext"
import {
  LayoutDashboard,
  Key,
  Activity,
  Settings,
  LogOut,
  Shield,
  Menu,
  X,
} from "lucide-react"
import { Avatar } from "@/components/ui/Avatar"
import { ThemeToggle } from "@/components/ui/ThemeToggle"

const NAV_ITEMS = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "API Keys", href: "/keys", icon: Key },
  { label: "Usage", href: "/usage", icon: Activity },
  { label: "Settings", href: "/settings/account", icon: Settings },
]

const SETTINGS_NAV = [
  { label: "Account", href: "/settings/account" },
  { label: "Security", href: "/settings/security" },
  { label: "Billing", href: "/settings/billing" },
  { label: "Danger zone", href: "/settings/danger" },
]

const isAdmin = (role: unknown): boolean =>
  Array.isArray(role) && role.includes("admin")

const SidebarBody = ({ onNavigate }: { onNavigate?: () => void }) => {
  const { user, getAvatarUrl, logout } = useAuth()
  const location = useLocation()
  const inSettings = location.pathname.startsWith("/settings/")

  return (
    <>
      <div className="flex h-16 items-center px-5">
        <Link
          to="/"
          onClick={onNavigate}
          className="text-h5 font-bold tracking-tight text-on-surface"
        >
          Authrix
        </Link>
      </div>

      <nav aria-label="Main" className="flex-1 space-y-1 px-3 py-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          // "Settings" owns its own sub-tree so the parent stays highlighted there.
          const active =
            item.href === "/settings/account"
              ? inSettings
              : location.pathname === item.href ||
                location.pathname.startsWith(`${item.href}/`)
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

        {inSettings && (
          <ul className="mt-3 space-y-1 border-l border-outline-variant pl-3">
            {SETTINGS_NAV.map((item) => (
              <li key={item.href}>
                <NavLink
                  to={item.href}
                  onClick={onNavigate}
                  aria-current={location.pathname === item.href ? "page" : undefined}
                  className={({ isActive }) =>
                    cn(
                      "block rounded-md px-3 py-1.5 text-sm transition-colors",
                      isActive
                        ? "text-primary"
                        : "text-secondary hover:text-on-surface"
                    )
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        )}

        {isAdmin(user?.role) && (
          <NavLink
            to="/admin/users"
            onClick={onNavigate}
            className="mt-4 flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-secondary transition-colors hover:bg-surface-container hover:text-on-surface"
          >
            <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
            Site administration
          </NavLink>
        )}
      </nav>

      <div className="border-t border-outline-variant p-3">
        <div className="flex items-center gap-1">
          <Link
            to="/profile"
            onClick={onNavigate}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-md p-2 transition-colors hover:bg-surface-container"
          >
            <Avatar src={getAvatarUrl()} alt={user?.username ?? "Account"} size="sm" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-on-surface">
                {user?.username ?? "Account"}
              </span>
              <span className="block truncate text-xs text-secondary">{user?.email}</span>
            </span>
          </Link>
          <ThemeToggle className="shrink-0" />
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="mt-1 flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-secondary transition-colors hover:bg-surface-container hover:text-on-surface"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          Sign out
        </button>
      </div>
    </>
  )
}

const AuthenticatedLayout = ({ children }: { children: React.ReactNode }) => {
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const location = useLocation()

  // Close the drawer whenever the route changes.
  React.useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  // Escape closes, and the page behind must not scroll while the drawer is open.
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
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-outline-variant bg-surface-container-lowest lg:flex">
        <SidebarBody />
      </aside>

      {/* Mobile drawer */}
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
            aria-label="Navigation"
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
        {/* Mobile top bar */}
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
          <Link to="/" className="text-h5 font-bold text-on-surface">
            Authrix
          </Link>
        </header>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  )
}

export { AuthenticatedLayout }
