import { Link } from 'react-router-dom';
import { APP_NAME } from '@/constants';

const productLinks = [
  { label: 'Features', href: '/features' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'Documentation', href: '/docs' },
];

const companyLinks = [
  { label: 'About', href: '/about' },
  { label: 'Blog', href: '/blog' },
  { label: 'Contact', href: '/contact' },
];

const legalLinks = [
  { label: 'Privacy', href: '/privacy' },
  { label: 'Terms', href: '/terms' },
  { label: 'Cookies', href: '/cookies' },
];

export default function Footer() {
  return (
    <footer className="relative mt-auto overflow-hidden border-t border-border bg-background/60 px-6 pb-16 pt-16">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 left-1/2 h-64 w-[720px] -translate-x-1/2 rounded-full blur-[110px]"
        style={{ background: 'var(--color-halo-primary)', opacity: 0.5 }}
      />

      <div className="relative mx-auto grid max-w-7xl gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-primary via-info to-tertiary shadow-[0_6px_18px_var(--color-halo-primary)]">
              <span className="h-2 w-2 rounded-full bg-on-primary/90" aria-hidden="true" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-foreground">
              {APP_NAME}
            </span>
          </div>

          <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
            Authentication infrastructure without the friction. Built for developers
            who want control, clarity, and a professional API access layer.
          </p>
        </div>

        <div>
          <h3 className="mb-4 text-sm font-semibold text-foreground">Product</h3>
          <div className="grid gap-3">
            {productLinks.map((link) => (
              <Link
                key={link.href}
                to={link.href}
                className="group inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="h-px w-0 bg-primary transition-all duration-300 group-hover:w-3" aria-hidden="true" />
                {link.label}
              </Link>
            ))}
          </div>
        </div>

        <div>
          <h3 className="mb-4 text-sm font-semibold text-foreground">Company</h3>
          <div className="grid gap-3">
            {companyLinks.map((link) => (
              <Link
                key={link.href}
                to={link.href}
                className="group inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="h-px w-0 bg-primary transition-all duration-300 group-hover:w-3" aria-hidden="true" />
                {link.label}
              </Link>
            ))}
          </div>
        </div>

        <div>
          <h3 className="mb-4 text-sm font-semibold text-foreground">Legal</h3>
          <div className="grid gap-3">
            {legalLinks.map((link) => (
              <Link
                key={link.href}
                to={link.href}
                className="group inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="h-px w-0 bg-primary transition-all duration-300 group-hover:w-3" aria-hidden="true" />
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="relative mx-auto mt-12 flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-sm text-muted-foreground">
        <p>
          © {new Date().getFullYear()} {APP_NAME}. All rights reserved.
        </p>
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
          API-first authentication
        </p>
      </div>
    </footer>
  );
}
