import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Headphones, Bell, CheckCircle2, Star, Power } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, PageLoader, StatCard } from '@/components/ui';
import { formatDuration, timeAgo } from '@/lib/utils';
import type { CallSession } from '@/types';

interface DashboardData {
  role: string;
  listener: { isOnline: boolean; isAcceptingCalls: boolean; approvalStatus: string; totalSessions: number } | null;
  stats: { pendingRequests: number; upcoming: number; completedSessions: number; rating: number | null; ratingCount: number };
  recentCompleted: CallSession[];
}

export default function ListenerDashboardPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [toggling, setToggling] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<DashboardData>('/api/v1/users/me/dashboard'),
    refetchInterval: 20_000,
  });

  const toggleOnline = async () => {
    if (!data?.listener) return;
    setToggling(true);
    try {
      const next = !data.listener.isOnline;
      await api('/api/v1/listeners/status', { method: 'PUT', body: { isOnline: next, isAcceptingCalls: next } });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast(next ? 'You are online — members can reach you.' : 'You are offline.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update status.', 'error');
    } finally {
      setToggling(false);
    }
  };

  if (isLoading) return <PageLoader />;

  const online = data?.listener?.isOnline ?? false;
  const approved = data?.listener?.approvalStatus === 'APPROVED';

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-ink-900">Listener dashboard</h1>
          <p className="mt-1 text-ink-500">Welcome back, {(user?.profile?.displayName ?? '').split(' ')[0]}.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-sm font-medium text-ink-900">{online ? 'Online — taking calls' : 'Offline'}</p>
            <p className="text-xs text-ink-300">{online ? 'Members see you in discovery' : 'Flip the switch to receive calls'}</p>
          </div>
          <button
            onClick={() => void toggleOnline()}
            disabled={toggling || !approved}
            role="switch"
            aria-checked={online}
            aria-label="Toggle online status"
            className={`relative h-8 w-14 rounded-full transition-colors disabled:opacity-50 ${online ? 'bg-teal-600' : 'bg-ink-300'}`}
          >
            <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${online ? 'left-7' : 'left-1'}`} />
          </button>
        </div>
      </div>

      {!approved && (
        <Card className="border-amber-200 bg-amber-50 p-5">
          <p className="flex items-start gap-2.5 text-sm text-amber-800">
            <Bell size={17} className="mt-0.5 shrink-0" />
            <span>
              Your listener application is <strong>{data?.listener?.approvalStatus.toLowerCase()}</strong>. Our team
              reviews applications before you appear in member discovery. You can still complete your profile and read
              the training material meanwhile.
            </span>
          </p>
        </Card>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Listener stats">
        <StatCard label="Pending requests" value={data?.stats.pendingRequests ?? 0} icon={<Bell size={18} />} hint="Calls waiting for you to accept" />
        <StatCard label="Completed sessions" value={data?.stats.completedSessions ?? 0} icon={<CheckCircle2 size={18} />} />
        <StatCard
          label="Rating"
          value={data?.stats.rating !== null && data?.stats.rating !== undefined ? data.stats.rating.toFixed(1) : '—'}
          icon={<Star size={18} />}
          hint={data?.stats.ratingCount ? `${data.stats.ratingCount} reviews` : 'No reviews yet'}
        />
        <StatCard label="Upcoming" value={data?.stats.upcoming ?? 0} icon={<Headphones size={18} />} hint="Accepted & connecting" />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="border-b border-ink-900/8 px-5 py-4">
            <h2 className="font-display text-lg text-ink-900">Recently completed</h2>
          </div>
          {(data?.recentCompleted ?? []).length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-ink-300">No completed sessions yet. Go online and your first call will find you.</p>
          ) : (
            <div className="divide-y divide-ink-900/6">
              {(data?.recentCompleted ?? []).map((s) => {
                const memberName = s.member?.profile?.anonymousName ?? s.member?.profile?.displayName ?? 'Member';
                return (
                  <div key={s.id} className="flex items-center justify-between px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <Avatar name={memberName} size="sm" />
                      <div>
                        <p className="text-sm font-medium text-ink-900">{memberName}</p>
                        <p className="text-xs text-ink-300">{timeAgo(s.updatedAt ?? s.createdAt)}</p>
                      </div>
                    </div>
                    <span className="text-sm text-ink-500">{formatDuration(s.durationSeconds)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-6">
          <h2 className="font-display text-lg text-ink-900">Listener reminders</h2>
          <ul className="mt-3 space-y-2.5 text-sm text-ink-500">
            <li className="flex gap-2.5"><Power size={15} className="mt-0.5 shrink-0 text-teal-600" /> Go online only when you can give full attention — in a quiet space.</li>
            <li className="flex gap-2.5"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-teal-600" /> You are a listener, not a clinician: never diagnose or advise on medication.</li>
            <li className="flex gap-2.5"><Star size={15} className="mt-0.5 shrink-0 text-teal-600" /> If a conversation raises safety concerns, report it right after the call.</li>
          </ul>
          <div className="mt-5 flex gap-2">
            <Badge tone={approved ? 'teal' : 'amber'}>{approved ? 'Approved listener' : `Application ${data?.listener?.approvalStatus.toLowerCase()}`}</Badge>
          </div>
        </Card>
      </div>
    </div>
  );
}
