import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CalendarDays, CheckCircle2, Star, ShieldCheck, Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { Badge, Button, Card, PageLoader, StatCard } from '@/components/ui';
import { formatDateTime, formatINR } from '@/lib/utils';
import type { Booking } from '@/types';

interface ProDashboard {
  role: string;
  professional: {
    id: string;
    verificationStatus: string;
    isVerified: boolean;
    consultationFee: number;
    currency: string;
    isAcceptingBookings: boolean;
  } | null;
  upcomingAppointments: (Booking & { member?: { profile?: { displayName?: string } } })[];
  stats: { completed: number; rating: number | null; ratingCount: number };
}

const statusTone: Record<string, 'teal' | 'amber' | 'red' | 'neutral' | 'green'> = {
  PENDING: 'amber', CONFIRMED: 'green', RESCHEDULED: 'teal', CANCELLED: 'neutral', COMPLETED: 'neutral', NO_SHOW: 'red',
};

export default function ProDashboardPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [toggling, setToggling] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<ProDashboard>('/api/v1/users/me/dashboard'),
    refetchInterval: 30_000,
  });

  const toggleBookings = async () => {
    if (!data?.professional) return;
    setToggling(true);
    try {
      const next = !data.professional.isAcceptingBookings;
      await api('/api/v1/professionals/profile', {
        method: 'PUT',
        body: { isAcceptingBookings: next },
      });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast(next ? 'You are accepting new bookings.' : 'New bookings paused.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update.', 'error');
    } finally {
      setToggling(false);
    }
  };

  if (isLoading) return <PageLoader />;

  const pro = data?.professional;
  const verified = pro?.isVerified ?? false;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-ink-900">Professional dashboard</h1>
          <p className="mt-1 text-ink-500">
            {(user?.profile?.displayName ?? '').split(' ')[0]} · {verified ? 'Verified practice' : 'Verification ' + (pro?.verificationStatus ?? '').toLowerCase().replace('_', ' ')}
          </p>
        </div>
        <Button variant={pro?.isAcceptingBookings ? 'outline' : 'primary'} onClick={() => void toggleBookings()} loading={toggling} disabled={!verified}>
          {pro?.isAcceptingBookings ? 'Pause new bookings' : 'Accept new bookings'}
        </Button>
      </div>

      {!verified && (
        <Card className="border-amber-200 bg-amber-50 p-5">
          <p className="flex items-start gap-2.5 text-sm text-amber-800">
            <ShieldCheck size={17} className="mt-0.5 shrink-0" />
            <span>
              Verification is <strong>{(pro?.verificationStatus ?? 'PENDING').toLowerCase().replace('_', ' ')}</strong>.
              Submit your qualifications for review — bookings stay closed until our team verifies your credentials.
              This protects clients and your licence.
            </span>
          </p>
        </Card>
      )}

      <section className="grid gap-4 sm:grid-cols-3" aria-label="Practice stats">
        <StatCard label="Upcoming appointments" value={data?.upcomingAppointments.length ?? 0} icon={<CalendarDays size={18} />} />
        <StatCard label="Completed consultations" value={data?.stats.completed ?? 0} icon={<CheckCircle2 size={18} />} />
        <StatCard
          label="Client rating"
          value={data?.stats.rating !== null && data?.stats.rating !== undefined ? data.stats.rating.toFixed(1) : '—'}
          icon={<Star size={18} />}
          hint={data?.stats.ratingCount ? `${data.stats.ratingCount} reviews` : 'No reviews yet'}
        />
      </section>

      <Card>
        <div className="border-b border-ink-900/8 px-5 py-4">
          <h2 className="font-display text-lg text-ink-900">Upcoming appointments</h2>
        </div>
        {(data?.upcomingAppointments ?? []).length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-ink-300">
            No confirmed appointments yet. Manage availability from the Appointments page.
          </p>
        ) : (
          <div className="divide-y divide-ink-900/6">
            {(data?.upcomingAppointments ?? []).map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div>
                  <p className="text-sm font-medium text-ink-900">{b.member?.profile?.displayName ?? 'Client'}</p>
                  <p className="text-xs text-ink-300">{formatDateTime(b.scheduledAt)} · {b.durationMins} min · {b.bookingNumber}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-ink-500">{formatINR(b.price, b.currency)}</span>
                  <Badge tone={statusTone[b.status] ?? 'neutral'}>{b.status.toLowerCase()}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="flex items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3">
          <Wallet className="text-teal-600" size={20} aria-hidden />
          <div>
            <p className="font-medium text-ink-900">Earnings & payouts</p>
            <p className="text-xs text-ink-500">Session revenue net of platform fee, with payout records.</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => (window.location.href = '/pro/earnings')}>View earnings</Button>
      </Card>
    </div>
  );
}
