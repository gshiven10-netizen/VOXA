import { useQuery } from '@tanstack/react-query';
import { BarChart3, TrendingUp, History, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, PageLoader, StatCard } from '@/components/ui';
import { AdminPageHeader } from '@/components/layout/AdminShell';
import { formatINR } from '@/lib/utils';

interface Overview {
  users: { total: number; members: number; activeListeners: number; verifiedProfessionals: number };
  bookingsByStatus: { status: string; count: number }[];
  completedSessions: number;
  revenue: { captured: number; capturedCount: number; refunded: number; refundCount: number };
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
    </div>
  );
}
