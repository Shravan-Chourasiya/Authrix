import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { m } from "motion/react"
import { BUTTON_HOVER } from "@/lib/motion"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        // The brand fill comes from `.btn-primary` so every primary action in
        // the product shares the same gradient and glow as the marketing CTAs.
        default: "btn-primary hover:brightness-110",
        destructive:
          "bg-destructive text-on-destructive shadow-lg shadow-destructive/20 hover:brightness-110",
        outline:
          "border border-outline bg-transparent text-on-surface hover:bg-surface-container",
        secondary:
          "bg-surface-container text-on-surface hover:bg-surface-container-high",
        ghost: "text-secondary hover:bg-surface-container hover:text-on-surface",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 px-6 py-3",
        sm: "h-9 px-4 py-2",
        lg: "h-12 px-8 py-4",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Render the child element instead of a <button>, inheriting button styles. */
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const classes = cn(buttonVariants({ variant, size, className }))

    if (asChild) {
      return <Slot ref={ref} className={classes} {...props} />
    }

    return (
      <m.button
        ref={ref}
        className={classes}
        {...BUTTON_HOVER}
        // motion.button has its own gesture prop signatures (onDrag, onAnimationStart…)
        // that are narrower than React's DOM handlers. The element is still a real
        // <button>, so the DOM props are valid at runtime.
        {...(props as React.ComponentProps<typeof m.button>)}
      />
    )
  }
)
Button.displayName = "Button"

export { Button }
