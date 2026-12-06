import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardCheck, CheckCircle2, XCircle, Phone, Clock } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, EmptyState, PageLoader } from '@/components/ui';
import { formatDateTime, formatINR, timeAgo } from '@/lib/utils';
import type { Booking } from '@/types';

const tone: Record<string, 'teal' | 'amber' | 'red' | 'neutral' | 'green'> = {
  PENDING: 'amber', CONFIRMED: 'green', RESCHEDULED: 'teal', CANCELLED: 'neutral', COMPLETED: 'neutral', NO_SHOW: 'red',
};

export default function ProBookingsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  // Bookings for the signed-in professional (their side of the schedule).
  const { data, isLoading } = useQuery({
    queryKey: ['pro', 'bookings'],
    queryFn: () => api<{ items: Booking[] }>('/api/v1/bookings?role=professional'),
    refetchInterval: 30_000,
  });

  const setStatus = async (b: Booking, status: Booking['status']) => {
    try {
      await api(`/api/v1/bookings/${b.id}/status`, { method: 'PUT', body: { status } });
      void queryClient.invalidateQueries({ queryKey: ['pro', 'bookings'] });
      toast(`Booking ${status.toLowerCase()}.`, 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update booking.', 'error');
    }
  };

  if (isLoading) return <PageLoader />;

  const pending = (data?.items ?? []).filter((b) => b.status === 'PENDING');
  const confirmed = (data?.items ?? []).filter((b) => b.status === 'CONFIRMED');
  const rest = (data?.items ?? []).filter((b) => !['PENDING', 'CONFIRMED'].includes(b.status));  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Booking requests</h1>
        <p className="mt-1 text-ink-500">Accept or decline requests; start the consultation room when the time comes.</p>
      </div>

      {pending.length > 0 && (
        <section aria-labelledby="pending-b">
          <h2 id="pending-b" className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-ink-500">
            <Clock size={14} /> Awaiting your response ({pending.length})
          </h2>
          <div className="space-y-3">
            {pending.map((b) => (
              <Card key={b.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={b.member?.profile?.displayName ?? 'Client'} />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink-900">{b.member?.profile?.displayName ?? 'Client'}</p>
                      <p className="text-xs text-ink-300">{formatDateTime(b.scheduledAt)} · {b.durationMins} min · {formatINR(b.price, b.currency)}</p>
                      {b.notes && <p className="mt-0.5 truncate text-xs text-ink-500">“{b.notes}”</p>}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" icon={<XCircle size={14} />} onClick={() => void setStatus(b, 'CANCELLED')}>
                      Decline
                    </Button>
                    <Button size="sm" icon={<CheckCircle2 size={14} />} onClick={() => void setStatus(b, 'CONFIRMED')}>
                      Accept
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="confirmed-b">
        <h2 id="confirmed-b" className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">Confirmed</h2>
        {confirmed.length === 0 ? (
          <EmptyState icon={<ClipboardCheck size={26} />} title="No confirmed bookings" description="Accepted requests and paid appointments appear here." />
        ) : (
          <div className="space-y-3">
            {confirmed.map((b) => (
              <Card key={b.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={b.member?.profile?.displayName ?? 'Client'} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink-900">{b.member?.profile?.displayName ?? 'Client'}</p>
                      <p className="text-xs text-ink-300">{formatDateTime(b.scheduledAt)} · {b.bookingNumber}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="green">confirmed</Badge>
                    <Button size="sm" icon={<Phone size={14} />} onClick={() => navigate(`/pro/room/${b.id}`)}>
                      Open consultation room
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => void setStatus(b, 'COMPLETED')}>
                      Mark completed
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {rest.length > 0 && (
        <section aria-labelledby="past-b">
          <h2 id="past-b" className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">Recent activity</h2>
          <div className="space-y-2">
            {rest.slice(0, 10).map((b) => (
              <Card key={b.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <p className="text-sm text-ink-700">
                  {b.member?.profile?.displayName ?? 'Client'} · {formatDateTime(b.scheduledAt)} · {timeAgo(b.updatedAt ?? b.createdAt ?? b.scheduledAt)}
                </p>
                <Badge tone={tone[b.status] ?? 'neutral'}>{b.status.toLowerCase()}</Badge>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
