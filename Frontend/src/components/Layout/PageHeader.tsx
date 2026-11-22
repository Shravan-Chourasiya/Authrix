import type { ReactNode } from "react"

interface PageHeaderProps {
  title: string
  description?: string
  /** Primary and secondary actions, right-aligned on wide screens. */
  actions?: ReactNode
  /** Optional badge or status indicator rendered next to the title. */
  meta?: ReactNode
}

/**
 * Consistent page title block: one <h1> per page, an optional description, and
 * an action slot that stacks below the title on small screens.
 */
const PageHeader = ({ title, description, actions, meta }: PageHeaderProps) => (
  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
    <div className="min-w-0">
      <h1 className="text-h3 font-semibold tracking-tight text-on-surface">
        {title}
      </h1>
      {meta && <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div>}
      {description && (
        <p className="mt-2 max-w-2xl text-sm text-secondary">{description}</p>
      )}
    </div>
    {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
  </div>
)

export { PageHeader }
