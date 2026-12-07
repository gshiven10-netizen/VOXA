import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import {
  AudioWaveform,
  LayoutDashboard,
  MessagesSquare,
  Compass,
  CalendarDays,
  History,
  Bell,
  CreditCard,
  Settings,
  LifeBuoy,
  Headphones,
  Stethoscope,
  ShieldCheck,
  Users,
  UserPlus,
  Shuffle,
  Radio,
  ClipboardCheck,
  BarChart3,
  FileClock,
  LogOut,
  Wallet,
  Menu,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useNotifications } from '@/hooks/useNotifications';
import { api } from '@/lib/api';
import { socket } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/ui';
import { IncomingCallListener, ActiveCallOverlay } from '@/components/call/CallOverlay';
import { CallProvider } from '@/hooks/useCall';

const navByRole: Record<string, { to: string; label: string; icon: typeof LayoutDashboard }[]> = {
  MEMBER: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/random', label: 'Random Anonymous Call', icon: Shuffle },
    { to: '/circles', label: 'Audio Circles', icon: Radio },
    { to: '/choose-conversation', label: 'New Conversation', icon: MessagesSquare },
    { to: '/contacts', label: 'Contacts & Direct Call', icon: UserPlus },
    { to: '/explore/listeners', label: 'Find a Listener', icon: Compass },
    { to: '/explore/professionals', label: 'Find a Professional', icon: Stethoscope },
    { to: '/bookings', label: 'Bookings', icon: CalendarDays },
    { to: '/history', label: 'Session History', icon: History },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/payments', label: 'Payments', icon: CreditCard },
    { to: '/settings', label: 'Settings', icon: Settings },
  ],
  LISTENER: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/random', label: 'Random Anonymous Call', icon: Shuffle },
    { to: '/circles', label: 'Audio Circles', icon: Radio },
    { to: '/contacts', label: 'Contacts & Direct Call', icon: UserPlus },
    { to: '/listener/requests', label: 'Incoming Requests', icon: Bell },
    { to: '/listener/availability', label: 'Availability', icon: CalendarDays },
    { to: '/listener/sessions', label: 'Sessions', icon: History },
    { to: '/listener/profile', label: 'My Profile', icon: Headphones },
    { to: '/listener/guidelines', label: 'Training', icon: ClipboardCheck },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/settings', label: 'Settings', icon: Settings },
  ],
  THERAPIST: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/random', label: 'Random Anonymous Call', icon: Shuffle },
    { to: '/circles', label: 'Audio Circles', icon: Radio },
    { to: '/contacts', label: 'Contacts & Direct Call', icon: UserPlus },
    { to: '/pro/verification', label: 'Verification', icon: ShieldCheck },
    { to: '/pro/calendar', label: 'Appointments', icon: CalendarDays },
    { to: '/pro/bookings', label: 'Booking Requests', icon: ClipboardCheck },
    { to: '/pro/profile', label: 'Professional Profile', icon: Stethoscope },
    { to: '/pro/earnings', label: 'Earnings', icon: Wallet },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/settings', label: 'Settings', icon: Settings },
  ],
  ADMIN: [
    { to: '/admin', label: 'Overview', icon: LayoutDashboard },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/listeners', label: 'Listener Review', icon: Headphones },
    { to: '/admin/professionals', label: 'Professional Verification', icon: ShieldCheck },
    { to: '/admin/sessions', label: 'Sessions & Bookings', icon: History },
    { to: '/admin/reports', label: 'Reports & Safety', icon: LifeBuoy },
    { to: '/admin/payments', label: 'Payments & Refunds', icon: CreditCard },
    { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: FileClock },
  ],
};

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { unreadCount } = useNotifications(!!user);
  const queryClient = useQueryClient();

  const { data: connSummary } = useQuery({
    queryKey: ['connections', 'unread'],
    queryFn: () => api<{ totalUnreadMessages?: number }>('/api/v1/users/connections'),
    enabled: !!user && user.role !== 'ADMIN',
    staleTime: 20_000,
  });

  useEffect(() => {
    const onMsg = () => {
      void queryClient.invalidateQueries({ queryKey: ['connections'] });
    };
    socket.on('chat:message', onMsg);
    return () => {
      socket.off('chat:message', onMsg);
    };
  }, [queryClient]);

  const unreadChatCount = connSummary?.totalUnreadMessages ?? 0;

  const nav = navByRole[user?.role ?? 'MEMBER'] ?? navByRole.MEMBER;

  return (
    <CallProvider>
      <div className="flex min-h-screen bg-cream-100">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-teal-600 focus:px-4 focus:py-2 focus:text-white">
          Skip to content
        </a>

        {/* Desktop sidebar */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-ink-900/8 bg-white lg:flex">
          <div className="flex h-16 items-center border-b border-ink-900/8 px-5">
            <Link to="/dashboard" className="flex items-center gap-2" aria-label="VOXA dashboard">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white">
                <AudioWaveform size={18} aria-hidden />
              </span>
              <span className="font-display text-lg font-semibold">VOXA</span>
            </Link>
          </div>
          <nav className="flex-1 space-y-0.5 overflow-y-auto p-3" aria-label="App navigation">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/admin'}
                className={({ isActive }) =>
                  cn(
                    'flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive ? 'bg-teal-50 text-teal-700' : 'text-ink-500 hover:bg-ink-900/5 hover:text-ink-900'
                  )
                }
              >
                <span className="flex items-center gap-2.5">
                  <item.icon size={17} aria-hidden />
                  {item.label}
                </span>
                {item.to === '/notifications' && unreadCount > 0 && (
                  <span className="rounded-full bg-teal-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">{unreadCount}</span>
                )}
                {item.to === '/contacts' && unreadChatCount > 0 && (
                  <span className="rounded-full bg-teal-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">{unreadChatCount}</span>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="border-t border-ink-900/8 p-4">
            <div className="flex items-center gap-3">
              <Avatar name={user?.profile?.displayName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink-900">{user?.profile?.displayName ?? user?.email}</p>
                <p className="truncate text-xs text-ink-300">
                  {user?.voxaId ? <span className="font-mono font-medium text-teal-700">{user.voxaId}</span> : user?.role.toLowerCase()}
                </p>
              </div>
              <button onClick={logout} className="rounded-lg p-2 text-ink-500 hover:bg-ink-900/5 hover:text-ink-900" aria-label="Log out" title="Log out">
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile header */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-ink-900/8 bg-white/90 px-4 backdrop-blur lg:hidden">
            <Link to="/dashboard" className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white">
                <AudioWaveform size={18} aria-hidden />
              </span>
              <span className="font-display text-lg font-semibold">VOXA</span>
            </Link>
            <div className="flex items-center gap-1">
              <Link to="/notifications" className="relative rounded-lg p-2 text-ink-700 hover:bg-ink-900/5" aria-label={`Notifications (${unreadCount} unread)`}>
                <Bell size={20} />
                {unreadCount > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-teal-600" />}
              </Link>
              <button className="rounded-lg p-2 text-ink-700" onClick={() => setMobileOpen((o) => !o)} aria-label="Toggle menu" aria-expanded={mobileOpen}>
                {mobileOpen ? <X size={22} /> : <Menu size={22} />}
              </button>
            </div>
          </header>
          {mobileOpen && (
            <nav className="border-b border-ink-900/8 bg-white px-3 py-2 lg:hidden" aria-label="Mobile app navigation">
              {nav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn('flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium', isActive ? 'bg-teal-50 text-teal-700' : 'text-ink-500')
                  }
                >
                  <item.icon size={17} aria-hidden />
                  {item.label}
                </NavLink>
              ))}
              <button onClick={logout} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-red-600">
                <LogOut size={17} /> Log out
              </button>
            </nav>
          )}

          <main id="main" className="flex-1 p-4 sm:p-6 lg:p-8">
            <div className="mx-auto w-full max-w-5xl">
              <Outlet />
            </div>
          </main>
        </div>

        {/* Call system overlays */}
        <IncomingCallListener />
        <ActiveCallOverlay />
      </div>
    </CallProvider>
  );
}
