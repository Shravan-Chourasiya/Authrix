import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { Shield } from "lucide-react"
import { Aurora } from "@/components/marketing/Aurora"

interface AuthLayoutProps {
  title: string
  description?: string
  children: ReactNode
  /** Rendered under the card, e.g. a link to the alternate auth route. */
  footer?: ReactNode
}

/**
 * Shared shell for every authentication screen: centred card, single <h1>,
 * brand link home. Keeping this in one place is what stops the six auth pages
 * from drifting apart visually.
 */
const AuthLayout = ({ title, description, children, footer }: AuthLayoutProps) => (
  <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-16">
    <Aurora variant="hero" />

    <div className="relative w-full max-w-md space-y-8">
      <div className="text-center">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 text-h5 font-bold tracking-tight text-on-surface"
          aria-label="Authrix home"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-primary via-info to-tertiary text-on-primary shadow-[0_6px_18px_var(--color-halo-primary)]">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          Authrix
        </Link>

        <h1 className="mt-6 text-h3 font-semibold tracking-tight text-on-surface">
          {title}
        </h1>

        {description && (
          <p className="mt-2 text-sm text-secondary">{description}</p>
        )}
      </div>

      <div className="gradient-ring rounded-2xl border border-border bg-surface-container-lowest/90 p-6 shadow-ambient backdrop-blur-xl sm:p-8" data-ring="strong">
        {children}
      </div>

      {footer && <div className="text-center text-sm text-secondary">{footer}</div>}
    </div>
  </div>
)

export { AuthLayout }
