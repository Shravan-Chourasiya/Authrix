import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, Shield } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { APP_NAME } from '@/constants';
import { useAuth } from '@/hooks/useAuth';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const navLinks = [
  { label: 'Features', href: '/features' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'Docs', href: '/docs' },
  { label: 'Blog', href: '/blog' },
  { label: 'About', href: '/about' },
  { label: 'Contact', href: '/contact' },
];

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user, logout } = useAuth();

  const isAdmin = Array.isArray(user?.role) && user.role.includes('admin');

  // Seeded lazily from the current scroll position rather than set inside the
  // effect, which would trigger a cascading render on mount.
  const [scrolled, setScrolled] = useState(
    () => typeof window !== 'undefined' && window.scrollY > 16
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const closeMenu = () => setMobileOpen(false);

  const handleLogout = async () => {
    closeMenu();
    try {
      await logout();
    } catch {
      // The store clears local session state even if the request fails.
    }
    navigate('/login');
  };

  // Matches a route and its children, so /blog/:slug still marks Blog current.
  const isCurrent = (href: string) =>
    location.pathname === href || location.pathname.startsWith(`${href}/`);

  const linkClass = (href: string) =>
    `relative rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
      isCurrent(href)
        ? 'bg-surface-container text-on-surface'
        : 'text-secondary hover:bg-surface-container hover:text-on-surface'
    }`;

  // Stacked mobile links get taller hit areas (44px) for comfortable touch use.
  const mobileLinkClass = (href: string) =>
    `rounded-lg px-4 py-3 text-sm font-medium transition-colors ${
      isCurrent(href)
        ? 'bg-surface-container text-on-surface'
        : 'text-secondary hover:bg-surface-container hover:text-on-surface'
    }`;

  return (
    <header
      className={`sticky top-0 z-50 border-b transition-all duration-300 ${
        scrolled
          ? 'border-outline-variant bg-background/80 shadow-sm backdrop-blur-xl'
          : 'border-transparent bg-background/40 backdrop-blur-md'
      }`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex h-16 items-center justify-between gap-4">
          <Link
            to="/"
            className="-my-2 flex items-center gap-2.5 py-2"
            onClick={closeMenu}
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-primary via-info to-tertiary text-on-primary shadow-[0_6px_18px_var(--color-halo-primary)]">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="text-h5 font-bold tracking-tight text-on-surface">
              {APP_NAME}
            </span>
          </Link>

          <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                to={link.href}
                aria-current={isCurrent(link.href) ? 'page' : undefined}
                className={linkClass(link.href)}
              >
                {link.label}
                {isCurrent(link.href) ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 -bottom-px h-px bg-gradient-to-r from-transparent via-primary to-transparent"
                  />
                ) : null}
              </Link>
            ))}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <ThemeToggle className="mr-1" />
            {isAuthenticated ? (
              <>
                {isAdmin && (
                  <Link
                    to="/admin/users"
                    className="flex items-center gap-2 rounded-lg border border-outline-variant px-4 py-2 text-sm font-medium text-secondary transition-colors hover:text-on-surface"
                  >
                    <Shield className="h-4 w-4" aria-hidden="true" />
                    Admin
                  </Link>
                )}
                <Link
                  to="/dashboard"
                  className="rounded-lg border border-outline-variant bg-surface-container px-4 py-2 text-sm font-medium text-on-surface transition-colors hover:border-outline"
                >
                  Dashboard
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-secondary transition-colors hover:text-on-surface"
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-lg px-4 py-2 text-sm font-medium text-secondary transition-colors hover:text-on-surface"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="btn-primary shine inline-flex items-center rounded-lg px-4 py-2 text-sm font-semibold transition-all hover:-translate-y-0.5"
                >
                  <span className="relative z-10">Start building</span>
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-outline-variant text-on-surface md:hidden"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.18 }}
              className="mb-3 overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest p-3 shadow-ambient md:hidden"
            >
              <nav aria-label="Main" className="grid gap-1">
                {navLinks.map((link) => (
                  <Link
                    key={link.href}
                    to={link.href}
                    onClick={closeMenu}
                    aria-current={isCurrent(link.href) ? 'page' : undefined}
                    className={mobileLinkClass(link.href)}
                  >
                    {link.label}
                  </Link>
                ))}

                <div className="mt-2 grid gap-2 border-t border-outline-variant pt-3">
                  <div className="flex items-center justify-between rounded-lg border border-outline-variant px-4 py-1.5">
                    <span className="text-sm font-medium text-secondary">Theme</span>
                    <ThemeToggle className="h-9 w-9" />
                  </div>
                  {isAuthenticated ? (
                    <>
                      {isAdmin && (
                        <Link
                          to="/admin/users"
                          onClick={closeMenu}
                          className="rounded-lg border border-outline-variant px-4 py-3 text-center text-sm font-medium text-secondary"
                        >
                          Admin
                        </Link>
                      )}
                      <Link
                        to="/dashboard"
                        onClick={closeMenu}
                        className="rounded-lg border border-outline-variant bg-surface-container px-4 py-3 text-center text-sm font-medium text-on-surface"
                      >
                        Dashboard
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        className="rounded-lg border border-outline-variant px-4 py-3.5 text-sm font-medium text-secondary"
                      >
                        Sign out
                      </button>
                    </>
                  ) : (
                    <>
                      <Link
                        to="/login"
                        onClick={closeMenu}
                        className="rounded-lg border border-outline-variant px-4 py-3 text-center text-sm font-medium text-on-surface"
                      >
                        Sign in
                      </Link>
                      <Link
                        to="/register"
                        onClick={closeMenu}
                        className="btn-primary rounded-lg px-4 py-3 text-center text-sm font-semibold"
                      >
                        Start building
                      </Link>
                    </>
                  )}
                </div>
              </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
}
