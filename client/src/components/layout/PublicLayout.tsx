import { Link, NavLink, Outlet } from 'react-router-dom';
import { useState } from 'react';
import { AudioWaveform, Download, Menu, X, Phone } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { InstallAppModal } from '@/components/ui/InstallAppModal';
import { cn } from '@/lib/utils';

const navLinks = [
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/explore', label: 'Explore' },
  { to: '/professionals', label: 'For Professionals' },
  { to: '/safety', label: 'Safety' },
];

export function Logo({ dark }: { dark?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2" aria-label="VOXA home">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white">
        <AudioWaveform size={20} aria-hidden />
      </span>
      <span className={cn('font-display text-xl font-semibold tracking-tight', dark ? 'text-white' : 'text-ink-900')}>
        VOXA
      </span>
    </Link>
  );
}

export function PublicLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const { user } = useAuth();
  const { isInstalled } = usePwaInstall();
  const appDest = user?.role === 'ADMIN' ? '/admin' : '/dashboard';

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-teal-600 focus:px-4 focus:py-2 focus:text-white">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-ink-900/8 bg-cream-50/90 backdrop-blur">
        <div className="container-voxa flex h-16 items-center justify-between">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
            {navLinks.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  cn('rounded-lg px-3 py-2 text-sm font-medium transition-colors', isActive ? 'text-teal-700' : 'text-ink-500 hover:text-ink-900 hover:bg-ink-900/5')
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            {!isInstalled && (
              <button
                type="button"
                onClick={() => setInstallOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-ink-900/12 px-3 py-2 text-xs font-medium text-ink-700 hover:border-teal-600/40 hover:text-teal-700"
              >
                <Download size={14} /> Get App
              </button>
            )}
            {user ? (
              <Link
                to={appDest}
                className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white shadow-soft transition-colors hover:bg-teal-700"
              >
                Open VOXA
              </Link>
            ) : (
              <>
                <Link to="/login" className="rounded-xl px-4 py-2 text-sm font-medium text-ink-700 hover:bg-ink-900/5">
                  Log in
                </Link>
                <Link
                  to="/register"
                  className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white shadow-soft transition-colors hover:bg-teal-700"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
          <button className="rounded-lg p-2 text-ink-700 md:hidden" onClick={() => setMobileOpen((o) => !o)} aria-label="Toggle menu" aria-expanded={mobileOpen}>
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {mobileOpen && (
          <nav className="border-t border-ink-900/8 bg-cream-50 px-4 py-3 md:hidden" aria-label="Mobile">
            {navLinks.map((l) => (
              <Link key={l.to} to={l.to} onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-ink-700 hover:bg-ink-900/5">
                {l.label}
              </Link>
            ))}
            <div className="mt-2 flex gap-2 border-t border-ink-900/8 pt-3">
              {user ? (
                <Link to={appDest} onClick={() => setMobileOpen(false)} className="flex-1 rounded-xl bg-teal-600 px-4 py-2.5 text-center text-sm font-medium text-white">
                  Open VOXA
                </Link>
              ) : (
                <>
                  <Link to="/login" className="flex-1 rounded-xl border border-ink-900/15 px-4 py-2.5 text-center text-sm font-medium">
                    Log in
                  </Link>
                  <Link to="/register" className="flex-1 rounded-xl bg-teal-600 px-4 py-2.5 text-center text-sm font-medium text-white">
                    Get Started
                  </Link>
                </>
              )}
            </div>
          </nav>
        )}
      </header>

      <main id="main" className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-ink-900/8 bg-white">
        <div className="container-voxa py-12">
          <div className="grid gap-10 md:grid-cols-4">
            <div>
              <Logo />
              <p className="mt-3 max-w-xs text-sm text-ink-500">
                Voice-first human connection, peer support and professional therapy — designed for India, built for trust.
              </p>
            </div>
            <nav aria-label="Product">
              <h4 className="text-sm font-semibold text-ink-900">Product</h4>
              <ul className="mt-3 space-y-2 text-sm text-ink-500">
                <li><Link to="/how-it-works" className="hover:text-teal-700">How It Works</Link></li>
                <li><Link to="/explore" className="hover:text-teal-700">Explore Support</Link></li>
                <li><Link to="/professionals" className="hover:text-teal-700">Professional Services</Link></li>
                <li><Link to="/install" className="hover:text-teal-700">Install Mobile &amp; Desktop App</Link></li>
                <li><Link to="/faq" className="hover:text-teal-700">FAQ</Link></li>
              </ul>
            </nav>
            <nav aria-label="Trust and safety">
              <h4 className="text-sm font-semibold text-ink-900">Trust & Safety</h4>
              <ul className="mt-3 space-y-2 text-sm text-ink-500">
                <li><Link to="/safety" className="hovwhaer:text-teal-700">Safety & Privacy</Link></li>
                <li><Link to="/crisis-support" className="hover:text-teal-700">Crisis Support</Link></li>
                <li><Link to="/community-guidelines" className="hover:text-teal-700">Community Guidelines</Link></li>
                <li><Link to="/contact" className="hover:text-teal-700">Contact / Help</Link></li>
              </ul>
            </nav>
            <nav aria-label="Legal">
              <h4 className="text-sm font-semibold text-ink-900">Legal</h4>
              <ul className="mt-3 space-y-2 text-sm text-ink-500">
                <li><Link to="/terms" className="hover:text-teal-700">Terms of Service</Link></li>
                <li><Link to="/privacy" className="hover:text-teal-700">Privacy Policy</Link></li>
                <li><Link to="/about" className="hover:text-teal-700">About VOXA</Link></li>
              </ul>
            </nav>
          </div>
          <div className="mt-10 flex flex-col gap-3 border-t border-ink-900/8 pt-6 text-xs text-ink-300 sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} VOXA. Peer support is not a substitute for professional care.</p>
            <p className="flex items-center gap-1.5">
              <Phone size={12} aria-hidden /> In an emergency, call 112 (India). VOXA is not an emergency service.
            </p>
          </div>
        </div>
      </footer>
      <InstallAppModal open={installOpen} onClose={() => setInstallOpen(false)} />
    </div>
  );
}
