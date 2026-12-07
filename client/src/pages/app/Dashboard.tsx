import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MessagesSquare, CalendarDays, History, Bell, Clock, ArrowRight, Star, HeartHandshake, UserPlus, Copy, Shuffle, Smile, Radio } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { Card, StatCard, Badge, Button, PageLoader, Avatar } from '@/components/ui';
import { BreathingWidget } from '@/components/ui/BreathingWidget';
import { formatDateTime, formatDuration } from '@/lib/utils';
import type { Booking, CallSession } from '@/types';

const statusTone: Record<string, 'teal' | 'amber' | 'red' | 'neutral' | 'green'> = {
  REQUESTED: 'amber',
  PENDING_ACCEPTANCE: 'amber',
  ACCEPTED: 'teal',
  CONNECTING: 'teal',
  ACTIVE: 'green',
  COMPLETED: 'neutral',
  CANCELLED: 'neutral',
  DECLINED: 'red',
  FAILED: 'red',
};

export default function DashboardPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () =>
      api<{
        role: string;
        recentSessions?: (CallSession & { host?: { profile?: { displayName?: string } } })[];
        upcomingBookings?: (Booking & { professionalProfile?: { title: string; user: { profile?: { displayName?: string } } } })[];
        stats: { pendingFeedback?: number; unreadNotifications?: number };
        moodSummary?: { totalCheckins: number; feltLighterCount: number; latestMood: string | null };
      }>('/api/v1/users/me/dashboard'),
    refetchInterval: 30_000,
  });

  const { data: categories } = useQuery({
    queryKey: ['public', 'categories'],
    queryFn: () => api<{ id: string; name: string; slug: string }[]>('/api/v1/categories'),
  });

  if (isLoading) return <PageLoader />;

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  })();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-ink-900">
            {greeting}, {(user?.profile?.displayName ?? 'friend').split(' ')[0]}
          </h1>
          <p className="mt-1 text-ink-500">What would help today?</p>
        </div>
        {user?.voxaId && (
          <div className="flex items-center gap-2 rounded-2xl border border-teal-600/20 bg-white px-4 py-2.5 shadow-soft">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-300">Your VOXA ID</p>
              <p className="font-mono text-sm font-bold text-teal-700">{user.voxaId}</p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Copy VOXA ID"
              onClick={() => {
                void navigator.clipboard.writeText(user.voxaId!).catch(() => undefined);
                toast(`Copied ${user.voxaId}`, 'success');
              }}
            >
              <Copy size={14} />
            </Button>
            <Link to="/contacts">
              <Button size="sm" variant="outline" icon={<UserPlus size={14} />}>Contacts</Button>
            </Link>
          </div>
        )}
      </div>

      {/* Primary CTA */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Link
          to="/random"
          className="group rounded-2xl bg-teal-600 p-6 text-white shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift"
        >
          <div className="flex items-center justify-between">
            <Shuffle size={24} aria-hidden />
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">Random Anonymous</span>
          </div>
          <p className="mt-3 font-display text-xl">Talk to someone random</p>
          <p className="mt-1 text-sm text-white/75">100% anonymous voice chat — accept or skip before talking.</p>
          <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium">
            Match anonymously <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
        <Link
          to="/choose-conversation"
          className="group rounded-2xl bg-[#1a4d4d] p-6 text-white shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift"
        >
          <div className="flex items-center justify-between">
            <MessagesSquare size={24} aria-hidden />
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">Trained Listener</span>
          </div>
          <p className="mt-3 font-display text-xl">Peer listeners</p>
          <p className="mt-1 text-sm text-white/70">Pick a topic & connect with a trained peer listener.</p>
          <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium">
            Start <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
        <Link
          to="/explore/professionals"
          className="group rounded-2xl bg-ink-900 p-6 text-white shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift"
        >
          <div className="flex items-center justify-between">
            <HeartHandshake size={24} aria-hidden />
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">Verified Professional</span>
          </div>
          <p className="mt-3 font-display text-xl">Book a professional</p>
          <p className="mt-1 text-sm text-white/70">Verified therapists, scheduled at your convenience.</p>
          <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium">
            Browse <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
      </div>

      {/* Category shortcuts */}
      {categories && categories.length > 0 && (
        <section aria-labelledby="quick-cat">
          <h2 id="quick-cat" className="text-sm font-semibold uppercase tracking-wide text-ink-500">Quick start</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              to="/circles"
              className="inline-flex items-center gap-1.5 rounded-full border border-teal-600/25 bg-teal-50 px-4 py-2 text-sm font-medium text-teal-700 transition-colors hover:bg-teal-100"
            >
              <Radio size={14} /> Audio Circles
            </Link>
            {categories.slice(0, 5).map((c) => (
              <Link
                key={c.id}
                to={`/choose-conversation?category=${c.id}`}
                className="rounded-full border border-ink-900/10 bg-white px-4 py-2 text-sm text-ink-700 transition-colors hover:border-teal-500/50 hover:text-teal-700"
              >
                {c.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Wellbeing snapshot */}
      {data?.moodSummary && data.moodSummary.totalCheckins > 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-4 border-teal-600/20 bg-teal-50/40 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-full bg-teal-600/10 text-teal-700">
              <Smile size={20} />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink-900">Your mood reflections</p>
              <p className="text-xs text-ink-600">
                {data.moodSummary.totalCheckins} check-in{data.moodSummary.totalCheckins === 1 ? '' : 's'} logged
                {data.moodSummary.feltLighterCount > 0 &&
                  ` · felt calmer or lighter after ${data.moodSummary.feltLighterCount} conversation${data.moodSummary.feltLighterCount === 1 ? '' : 's'}`}
                {data.moodSummary.latestMood && ` · latest: ${data.moodSummary.latestMood}`}
              </p>
            </div>
          </div>
          <Link to="/random">
            <Button size="sm" variant="outline">Start a check-in call</Button>
          </Link>
        </Card>
      )}

      <BreathingWidget />

      {/* Stats */}
      <section className="grid gap-4 sm:grid-cols-3" aria-label="Your snapshot">
        <StatCard
          label="Pending feedback"
          value={data?.stats.pendingFeedback ?? 0}
          icon={<Star size={18} />}
          hint={data && data.stats.pendingFeedback ? 'A session you completed awaits a rating' : 'All caught up'}
        />
        <StatCard label="Unread notifications" value={data?.stats.unreadNotifications ?? 0} icon={<Bell size={18} />} />
        <StatCard
          label="Upcoming appointments"
          value={data?.upcomingBookings?.length ?? 0}
          icon={<CalendarDays size={18} />}
          hint={data?.upcomingBookings?.[0] ? `Next: ${formatDateTime(data.upcomingBookings[0].scheduledAt)}` : 'Nothing scheduled'}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recent sessions */}
        <Card>
          <div className="flex items-center justify-between border-b border-ink-900/8 px-5 py-4">
            <h2 className="font-display text-lg text-ink-900">Recent sessions</h2>
            <Link to="/history" className="text-sm font-medium text-teal-700 hover:text-teal-600">View all</Link>
          </div>
          <div className="divide-y divide-ink-900/6">
            {(data?.recentSessions ?? []).length === 0 && (
              <p className="px-5 py-8 text-center text-sm text-ink-300">No sessions yet — your first conversation is a click away.</p>
            )}
            {(data?.recentSessions ?? []).map((s) => {
              const peerProfile = s.memberId === user?.id ? s.host?.profile : s.member?.profile;
              const other =
                s.sessionType === 'COMMUNITY_VOICE'
                  ? (peerProfile?.anonymousName ?? peerProfile?.displayName ?? 'Anonymous Peer')
                  : (peerProfile?.displayName ?? peerProfile?.anonymousName ?? 'Listener');
              return (
                <div key={s.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={other} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink-900">{other}</p>
                      <p className="text-xs text-ink-300">{formatDuration(s.durationSeconds)} · {new Date(s.createdAt).toLocaleDateString()}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={statusTone[s.status] ?? 'neutral'}>{s.status.toLowerCase()}</Badge>
                    {s.status === 'COMPLETED' && (
                      <Link to={`/sessions/${s.id}/feedback`} className="text-xs font-medium text-teal-700 hover:underline">
                        Rate
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Upcoming bookings */}
        <Card>
          <div className="flex items-center justify-between border-b border-ink-900/8 px-5 py-4">
            <h2 className="font-display text-lg text-ink-900">Upcoming appointments</h2>
            <Link to="/bookings" className="text-sm font-medium text-teal-700 hover:text-teal-600">Manage</Link>
          </div>
          <div className="divide-y divide-ink-900/6">
            {(data?.upcomingBookings ?? []).length === 0 && (
              <p className="px-5 py-8 text-center text-sm text-ink-300">Nothing scheduled yet.</p>
            )}
            {(data?.upcomingBookings ?? []).map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink-900">
                    {b.professionalProfile?.user.profile?.displayName ?? 'Professional'}
                  </p>
                  <p className="flex items-center gap-1 text-xs text-ink-300">
                    <Clock size={11} /> {formatDateTime(b.scheduledAt)} · {b.durationMins} min
                  </p>
                </div>
                <Badge tone={b.status === 'CONFIRMED' ? 'green' : 'amber'}>{b.status.toLowerCase()}</Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Help strip */}
      <div className="flex flex-col items-start justify-between gap-3 rounded-2xl bg-peach-100/70 p-5 sm:flex-row sm:items-center">
        <p className="text-sm text-ink-700">
          <strong>Need help or want to report something?</strong> Support and safety tools are always one tap away.
        </p>
        <Button variant="outline" size="sm" onClick={() => navigate('/help')}>
          Help & safety
        </Button>
      </div>
    </div>
  );
}
