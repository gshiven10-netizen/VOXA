import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Users, Headphones, ShieldCheck, History, LifeBuoy, CreditCard, ClipboardCheck, IndianRupee, AlertTriangle } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge, Card, PageLoader, StatCard } from '@/components/ui';
import { AdminPageHeader } from '@/components/layout/AdminShell';
import { formatINR } from '@/lib/utils';

interface Overview {
  users: { total: number; members: number; activeListeners: number; verifiedProfessionals: number };
  bookingsByStatus: { status: string; count: number }[];
  completedSessions: number;
  pending: { listenerApprovals: number; professionalVerifications: number };
  safety: { openReports: number; openSafetyCases: number };
  revenue: { captured: number; capturedCount: number; refunded: number; refundCount: number };
}

export default function AdminOverviewPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => api<Overview>('/api/v1/admin/overview'),
    refetchInterval: 30_000,
  });

  if (isLoading || !data) return <PageLoader />;

  const queues = [
    {
      to: '/admin/listeners',
      icon: Headphones,
      title: 'Listener applications',
      count: data.pending.listenerApprovals,
      desc: 'Review and approve new peer listeners',
      tone: data.pending.listenerApprovals > 0 ? 'amber' : 'neutral',
    },
    {
      to: '/admin/professionals',
      icon: ShieldCheck,
      title: 'Professional verifications',
      count: data.pending.professionalVerifications,
      desc: 'Verify licences before bookings open',
      tone: data.pending.professionalVerifications > 0 ? 'amber' : 'neutral',
    },
    {
      to: '/admin/reports',
      icon: LifeBuoy,
      title: 'Reports & safety cases',
      count: data.safety.openReports + data.safety.openSafetyCases,
      desc: 'Open reports awaiting human review',
      tone: data.safety.openReports > 0 ? 'red' : 'neutral',
    },
  ] as const;

  return (
    <div className="space-y-8">
      <AdminPageHeader title="Platform overview" subtitle="Operational snapshot from live data. Nothing here exposes conversation content." />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Key metrics">
        <StatCard label="Active accounts" value={data.users.total} icon={<Users size={18} />} hint={`${data.users.members} members`} />
        <StatCard label="Listeners online now" value={data.users.activeListeners} icon={<Headphones size={18} />} />
        <StatCard label="Verified professionals" value={data.users.verifiedProfessionals} icon={<ShieldCheck size={18} />} />
        <StatCard label="Completed sessions" value={data.completedSessions} icon={<History size={18} />} />
      </section>

      <section className="grid gap-4 sm:grid-cols-3" aria-label="Revenue">
        <StatCard label="Payments captured" value={formatINR(data.revenue.captured)} icon={<IndianRupee size={18} />} hint={`${data.revenue.capturedCount} transactions`} />
        <StatCard label="Refunded" value={formatINR(data.revenue.refunded)} icon={<CreditCard size={18} />} hint={`${data.revenue.refundCount} refunds`} />
        <StatCard
          label="Bookings by status"
          value={data.bookingsByStatus.map((b) => `${b.count} ${b.status.toLowerCase()}`).join(' · ') || '—'}
          icon={<ClipboardCheck size={18} />}
        />
      </section>

      <section aria-labelledby="work-queues">
        <h2 id="work-queues" className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">Work queues</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {queues.map((q) => (
            <Link key={q.to} to={q.to} className="group rounded-2xl border border-ink-900/8 bg-white p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift">
              <div className="flex items-center justify-between">
                <q.icon size={20} className="text-teal-600" aria-hidden />
                <Badge tone={q.tone === 'amber' ? 'amber' : q.tone === 'red' ? 'red' : 'neutral'}>
                  {q.count > 0 ? `${q.count} pending` : 'clear'}
                </Badge>
              </div>
              <p className="mt-3 font-medium text-ink-900">{q.title}</p>
              <p className="mt-1 text-sm text-ink-500">{q.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      {data.safety.openSafetyCases > 0 && (
        <Card className="border-red-200 bg-red-50 p-5">
          <p className="flex items-start gap-2.5 text-sm text-red-800">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <span>
              <strong>{data.safety.openSafetyCases} open safety case{data.safety.openSafetyCases > 1 ? 's' : ''}</strong> require review.{' '}
              <Link to="/admin/reports" className="font-medium underline">Open the safety queue</Link>
            </span>
          </p>
        </Card>
      )}
    </div>
  );
}
