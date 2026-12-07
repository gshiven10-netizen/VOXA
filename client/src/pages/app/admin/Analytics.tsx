import { useQuery } from '@tanstack/react-query';
import { Activity, BarChart3, TrendingUp, History, Users, Wifi } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge, Card, PageLoader, StatCard } from '@/components/ui';
import { AdminPageHeader } from '@/components/layout/AdminShell';
import { formatINR } from '@/lib/utils';

interface Overview {
  users: { total: number; members: number; activeListeners: number; verifiedProfessionals: number };
  bookingsByStatus: { status: string; count: number }[];
  completedSessions: number;
  revenue: { captured: number; capturedCount: number; refunded: number; refundCount: number };
  webrtc?: {
    measuredCalls: number;
    avgRttMs: number | null;
    avgJitterMs: number | null;
    avgPacketLossPct: number | null;
    ratingBreakdown: { good: number; fair: number; poor: number };
    candidateBreakdown: { host: number; srflx: number; relay: number };
  };
}

export default function AdminAnalyticsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => api<Overview>('/api/v1/admin/overview'),
  });

  if (isLoading || !data) return <PageLoader />;

  const maxBookings = Math.max(1, ...data.bookingsByStatus.map((b) => b.count));
  const avgPerSession = data.completedSessions > 0 ? data.revenue.captured / data.completedSessions : 0;
  const refundRate = data.revenue.capturedCount > 0 ? (data.revenue.refundCount / data.revenue.capturedCount) * 100 : 0;

  return (
    <div className="space-y-8">
      <AdminPageHeader title="Platform analytics" subtitle="Privacy-preserving aggregates only. No conversation data, no per-user browsing profiles." />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Aggregate metrics">
        <StatCard label="Total accounts" value={data.users.total} icon={<Users size={18} />} hint={`${data.users.members} members · ${data.users.activeListeners} listeners online`} />
        <StatCard label="Completed sessions" value={data.completedSessions} icon={<History size={18} />} />
        <StatCard label="Avg revenue / session" value={formatINR(Math.round(avgPerSession))} icon={<TrendingUp size={18} />} />
        <StatCard label="Refund rate" value={`${refundRate.toFixed(1)}%`} icon={<BarChart3 size={18} />} hint={`${data.revenue.refundCount} of ${data.revenue.capturedCount} payments`} />
      </section>

      <Card className="p-6">
        <h2 className="font-display text-lg text-ink-900">Bookings by status</h2>
        <div className="mt-5 space-y-3">
          {data.bookingsByStatus.length === 0 && <p className="text-sm text-ink-300">No bookings yet.</p>}
          {data.bookingsByStatus.map((b) => (
            <div key={b.status} className="flex items-center gap-3">
              <span className="w-28 text-sm capitalize text-ink-500">{b.status.toLowerCase()}</span>
              <div className="h-6 flex-1 overflow-hidden rounded-lg bg-cream-100">
                <div
                  className="flex h-full items-center justify-end rounded-lg bg-teal-600 pr-2 text-[11px] font-semibold text-white transition-all"
                  style={{ width: `${Math.max(8, (b.count / maxBookings) * 100)}%` }}
                >
                  {b.count}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-6">
          <h2 className="font-display text-lg text-ink-900">Revenue</h2>
          <p className="mt-2 font-display text-3xl text-teal-700">{formatINR(data.revenue.captured)}</p>
          <p className="mt-1 text-sm text-ink-500">{data.revenue.capturedCount} captured payments</p>
          <p className="mt-3 text-sm text-ink-500">Refunded: <strong>{formatINR(data.revenue.refunded)}</strong> ({data.revenue.refundCount})</p>
        </Card>
        <Card className="p-6">
          <h2 className="font-display text-lg text-ink-900">Supply health</h2>
          <ul className="mt-3 space-y-2 text-sm text-ink-500">
            <li>Active listeners online: <strong>{data.users.activeListeners}</strong></li>
            <li>Verified professionals: <strong>{data.users.verifiedProfessionals}</strong></li>
            <li>Registered members: <strong>{data.users.members}</strong></li>
          </ul>
          <p className="mt-3 rounded-xl bg-cream-100 p-3 text-xs leading-relaxed text-ink-500">
            A healthy marketplace keeps listener availability ahead of member demand. Watch “bookings stuck in
            PENDING” — it usually signals payment friction.
          </p>
        </Card>
      </div>

      {data.webrtc && (
        <Card className="space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg text-ink-900">
                <Wifi size={18} className="text-teal-600" /> WebRTC Call Quality &amp; Network Reliability
              </h2>
              <p className="mt-0.5 text-xs text-ink-500">
                Aggregate ICE telemetry sampled from the last 200 completed voice sessions ({data.webrtc.measuredCalls} measured).
              </p>
            </div>
            <Badge tone="teal">
              <Activity size={12} /> {data.webrtc.measuredCalls} telemetry samples
            </Badge>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-cream-50 p-4">
              <p className="text-xs font-medium text-ink-500">Avg Round-Trip Time (RTT)</p>
              <p className="mt-1 font-display text-2xl text-ink-900">
                {data.webrtc.avgRttMs !== null ? `${data.webrtc.avgRttMs} ms` : '—'}
              </p>
            </div>
            <div className="rounded-xl bg-cream-50 p-4">
              <p className="text-xs font-medium text-ink-500">Avg Audio Jitter</p>
              <p className="mt-1 font-display text-2xl text-ink-900">
                {data.webrtc.avgJitterMs !== null ? `${data.webrtc.avgJitterMs} ms` : '—'}
              </p>
            </div>
            <div className="rounded-xl bg-cream-50 p-4">
              <p className="text-xs font-medium text-ink-500">Avg Packet Loss</p>
              <p className="mt-1 font-display text-2xl text-ink-900">
                {data.webrtc.avgPacketLossPct !== null ? `${data.webrtc.avgPacketLossPct}%` : '—'}
              </p>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Call quality ratings</p>
              {(['good', 'fair', 'poor'] as const).map((tier) => {
                const count = data.webrtc!.ratingBreakdown[tier];
                const total = Math.max(1, data.webrtc!.measuredCalls);
                const pct = Math.round((count / total) * 100);
                const barTone = tier === 'good' ? 'bg-emerald-600' : tier === 'fair' ? 'bg-amber-500' : 'bg-red-500';
                return (
                  <div key={tier} className="flex items-center gap-3 text-xs">
                    <span className="w-12 capitalize text-ink-600">{tier}</span>
                    <div className="h-4 flex-1 overflow-hidden rounded-full bg-cream-100">
                      <div className={`h-full rounded-full ${barTone}`} style={{ width: `${count > 0 ? Math.max(6, pct) : 0}%` }} />
                    </div>
                    <span className="w-14 text-right font-medium text-ink-700">{count} ({pct}%)</span>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">ICE candidate path</p>
              <div className="flex flex-wrap gap-2">
                <Badge tone="green">Direct / Host: {data.webrtc.candidateBreakdown.host}</Badge>
                <Badge tone="teal">STUN (srflx): {data.webrtc.candidateBreakdown.srflx}</Badge>
                <Badge tone="amber">TURN Relay: {data.webrtc.candidateBreakdown.relay}</Badge>
              </div>
              <p className="text-xs leading-relaxed text-ink-500">
                High TURN relay percentages indicate strict corporate or symmetric NAT firewalls; verify TURN credentials remain healthy.
              </p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
