import * as React from "react"
import { cn } from "@/lib/utils"

interface ToggleProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** Accessible name. Provide this or wrap the control in a labelled field. */
  label?: string
}

/**
 * Binary switch. Implemented as a real toggle button so keyboard, focus and
 * screen-reader semantics come from the platform rather than from CSS.
 */
const Toggle = React.forwardRef<HTMLButtonElement, ToggleProps>(
  ({ className, checked, onCheckedChange, label, disabled, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-transparent transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-primary" : "bg-surface-container-highest",
        className
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none block h-5 w-5 rounded-full shadow-sm transition-transform",
          checked ? "translate-x-[22px] bg-on-primary" : "translate-x-0.5 bg-on-surface"
        )}
      />
    </button>
  )
)
Toggle.displayName = "Toggle"

export { Toggle }
