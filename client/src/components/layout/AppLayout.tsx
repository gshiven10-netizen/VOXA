import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AudioWaveform,
  LayoutDashboard,
  MessagesSquare,
  Compass,
  CalendarDays,
  History,
  Bell,
  BellRing,
  CreditCard,
  Download,
  Settings,
  LifeBuoy,
  Headphones,
  Stethoscope,
  ShieldCheck,
  Users,
  UserPlus,
  Shuffle,
  Radio,
  Sparkles,
  ClipboardCheck,
  BarChart3,
  FileClock,
  LogOut,
  Wallet,
  Menu,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useNotifications } from '@/hooks/useNotifications';
import { useToast } from '@/hooks/useToast';
import { api } from '@/lib/api';
import { showDesktopPopup, subscribeToWebPush } from '@/lib/pushNotifications';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { InstallAppModal } from '@/components/ui/InstallAppModal';
import { playCallCue } from '@/lib/soundCues';
import { socket } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { Avatar, Button } from '@/components/ui';
import { IncomingCallListener, ActiveCallOverlay } from '@/components/call/CallOverlay';
import { CallProvider } from '@/hooks/useCall';

const navByRole: Record<string, { to: string; label: string; icon: typeof LayoutDashboard }[]> = {
  MEMBER: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/random', label: 'Random Anonymous Call', icon: Shuffle },
    { to: '/circles', label: 'Audio Circles', icon: Radio },
    { to: '/ai-companion', label: 'AI Companion', icon: Sparkles },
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
    { to: '/ai-companion', label: 'AI Companion', icon: Sparkles },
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
    { to: '/ai-companion', label: 'AI Companion', icon: Sparkles },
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
  const location = useLocation();
  const { toast } = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const { unreadCount } = useNotifications(!!user);
  const { isInstalled } = usePwaInstall();
  const queryClient = useQueryClient();
  const [showPushPrompt, setShowPushPrompt] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    return Notification.permission === 'default' && localStorage.getItem('voxa_push_banner_dismissed') !== '1';
  });
  const [enablingPush, setEnablingPush] = useState(false);

  const { data: connSummary } = useQuery({
    queryKey: ['connections', 'unread'],
    queryFn: () => api<{ totalUnreadMessages?: number }>('/api/v1/users/connections'),
    enabled: !!user && user.role !== 'ADMIN',
    staleTime: 20_000,
  });

  // Automatically sync Web Push subscription whenever notification permission is already granted.
  useEffect(() => {
    if (!user || typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      void subscribeToWebPush();
    }
  }, [user?.id]);

  useEffect(() => {
    const onMsg = (raw: unknown) => {
      const msg = raw as { connectionId?: string; senderId?: string; senderName?: string; text?: string };
      void queryClient.invalidateQueries({ queryKey: ['connections'] });
      if (msg?.senderId && msg.senderId !== user?.id && msg.text) {
        const sender = msg.senderName || 'Your contact';
        if (location.pathname !== '/contacts' || document.hidden) {
          playCallCue('incoming');
          toast(`${sender}: ${msg.text.slice(0, 75)}`, 'info');
        }
        if (document.hidden) {
          showDesktopPopup(sender, msg.text.slice(0, 100), '/contacts', msg.connectionId ? `chat-${msg.connectionId}` : undefined);
        }
      }
    };
    const onBookingMsg = (raw: unknown) => {
      const msg = raw as { senderId?: string; text?: string };
      if (msg?.senderId && msg.senderId !== user?.id && msg.text) {
        if (location.pathname !== '/bookings' || document.hidden) {
          playCallCue('incoming');
          toast(`Appointment message: ${msg.text.slice(0, 70)}`, 'info');
        }
        if (document.hidden) {
          showDesktopPopup('New VOXA appointment message', msg.text.slice(0, 100), '/bookings', 'booking-msg');
        }
      }
    };
    socket.on('chat:message', onMsg);
    socket.on('booking:message', onBookingMsg);
    return () => {
      socket.off('chat:message', onMsg);
      socket.off('booking:message', onBookingMsg);
    };
  }, [queryClient, user?.id, location.pathname, toast]);

  const handleEnablePopups = async () => {
    setEnablingPush(true);
    try {
      const res = await subscribeToWebPush();
      setShowPushPrompt(false);
      if (res.pushSubscribed) {
        toast('Call & message popups enabled — works online and offline!', 'success');
      } else if (res.permission === 'granted') {
        toast(res.reason || 'Desktop & in-app popup alerts enabled.', 'info');
      } else {
        toast(res.reason || 'Permission was not granted.', 'error');
      }
    } finally {
      setEnablingPush(false);
    }
  };

  const dismissPushPrompt = () => {
    localStorage.setItem('voxa_push_banner_dismissed', '1');
    setShowPushPrompt(false);
  };

  const unreadChatCount = connSummary?.totalUnreadMessages ?? 0;
  const totalUnread = unreadCount + unreadChatCount;
  const [networkOnline, setNetworkOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOffline = () => setNetworkOnline(false);
    const onOnline = () => {
      setNetworkOnline(true);
      void queryClient.invalidateQueries({ queryKey: ['connections'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [queryClient]);

  useEffect(() => {
    const baseTitle = 'VOXA — A conversation can change how you feel';
    document.title = totalUnread > 0 ? `(${totalUnread}) ${baseTitle}` : baseTitle;
    return () => {
      document.title = baseTitle;
    };
  }, [totalUnread]);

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
            {!isInstalled && (
              <button
                type="button"
                onClick={() => setInstallOpen(true)}
                className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-teal-600/25 bg-teal-50/70 px-3 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-100"
              >
                <Download size={14} /> Install VOXA App
              </button>
            )}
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
              {!networkOnline && (
                <div className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-500/35 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
                  <WifiOff size={15} className="shrink-0 text-amber-700" />
                  <span>You appear to be offline — reconnecting automatically once signal returns.</span>
                </div>
              )}
              {showPushPrompt && user?.role !== 'ADMIN' && (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-600/25 bg-teal-50/70 px-4 py-3 text-sm">
                  <div className="flex items-center gap-2.5 text-ink-800">
                    <BellRing size={17} className="shrink-0 text-teal-600" />
                    <span>Turn on popup notifications so you never miss a friend&apos;s call or text — even when offline.</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" loading={enablingPush} onClick={() => void handleEnablePopups()}>
                      Enable popups
                    </Button>
                    <Button size="sm" variant="ghost" onClick={dismissPushPrompt}>
                      Not now
                    </Button>
                  </div>
                </div>
              )}
              <Outlet />
            </div>
          </main>
        </div>

        {/* Call system overlays */}
        <IncomingCallListener />
        <ActiveCallOverlay />
        <InstallAppModal open={installOpen} onClose={() => setInstallOpen(false)} />
      </div>
    </CallProvider>
  );
}
