import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CalendarDays, CreditCard, XCircle, Phone } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { useCall } from '@/hooks/useCall';
import { Avatar, Badge, Button, Card, EmptyState, PageLoader } from '@/components/ui';
import { formatDateTime, formatINR } from '@/lib/utils';
import type { Booking } from '@/types';

const bookingTone: Record<string, 'teal' | 'amber' | 'red' | 'neutral' | 'green'> = {
  PENDING: 'amber', CONFIRMED: 'green', RESCHEDULED: 'teal', CANCELLED: 'neutral', COMPLETED: 'neutral', NO_SHOW: 'red',
};

export default function BookingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { call, startCall } = useCall();
  const [payingId, setPayingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['bookings'],
    queryFn: () => api<{ items: Booking[] }>('/api/v1/bookings'),
  });

  const pay = async (booking: Booking) => {
    setPayingId(booking.id);
    try {
      const intent = await api<{ paymentId: string; isDemo: boolean; provider: string; amount: number }>(
        '/api/v1/payments/create-intent',
        { method: 'POST', body: { bookingId: booking.id } }
      );

      if (intent.isDemo) {
        // Demo provider: confirm on the server (simulated, clearly labelled).
        await api('/api/v1/payments/demo-confirm', { method: 'POST', body: { paymentId: intent.paymentId } });
        toast(`Demo payment of ${formatINR(intent.amount)} confirmed — no real money moved.`, 'success');
      } else {
        toast('Redirecting to the payment provider…', 'info');
        // Production: open Razorpay Checkout with intent.keyId + intent.providerOrderId here.
      }
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Payment failed.', 'error');
    } finally {
      setPayingId(null);
    }
  };

  const cancel = async (booking: Booking) => {
    setCancellingId(booking.id);
    try {
      await api(`/api/v1/bookings/${booking.id}/status`, { method: 'PUT', body: { status: 'CANCELLED' } });
      toast('Booking cancelled.', 'info');
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not cancel the booking.', 'error');
    } finally {
      setCancellingId(null);
    }
  };

  if (isLoading) return <PageLoader />;

  const upcoming = (data?.items ?? []).filter((b) => ['PENDING', 'CONFIRMED', 'RESCHEDULED'].includes(b.status));
  const past = (data?.items ?? []).filter((b) => !['PENDING', 'CONFIRMED', 'RESCHEDULED'].includes(b.status));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Bookings & upcoming sessions</h1>
        <p className="mt-1 text-ink-500">Scheduled professional consultations and their payment status.</p>
      </div>

      {upcoming.length === 0 && past.length === 0 && (
        <EmptyState
          icon={<CalendarDays size={28} />}
          title="No bookings yet"
          description="Browse verified professionals and schedule your first consultation."
          action={<Link to="/explore/professionals"><Button>Browse professionals</Button></Link>}
        />
      )}

      {upcoming.length > 0 && (
        <section aria-labelledby="upcoming-bookings">
          <h2 id="upcoming-bookings" className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">Upcoming</h2>
          <div className="space-y-3">
            {upcoming.map((b) => (
              <Card key={b.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={b.professionalProfile?.user.profile?.displayName} />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink-900">
                        {b.professionalProfile?.user.profile?.displayName ?? 'Professional'}
                        <span className="ml-2 text-xs font-normal text-ink-300">{b.professionalProfile?.title}</span>
                      </p>
                      <p className="text-xs text-ink-500">{formatDateTime(b.scheduledAt)} · {b.durationMins} min · {b.bookingNumber}</p>
                      {b.notes && <p className="mt-0.5 truncate text-xs text-ink-300">Note: {b.notes}</p>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={bookingTone[b.status] ?? 'neutral'}>{b.status.toLowerCase()}</Badge>
                    <span className="text-sm font-medium text-ink-900">{formatINR(b.price, b.currency)}</span>
                    {b.status === 'PENDING' && (
                      <Button size="sm" loading={payingId === b.id} onClick={() => void pay(b)} icon={<CreditCard size={14} />}>
                        Pay to confirm
                      </Button>
                    )}
                    {b.status === 'CONFIRMED' && (
                      <Button
                        size="sm"
                        icon={<Phone size={14} />}
                        disabled={!!call}
                        onClick={async () => {
                          try {
                            await startCall({
                              hostId: b.professionalProfile!.user.id,
                              hostName: b.professionalProfile?.user.profile?.displayName ?? 'Professional',
                              sessionType: 'PROFESSIONAL_CONSULTATION',
                            });
                          } catch (err) {
                            toast(err instanceof Error ? err.message : 'Could not start the session.', 'error');
                          }
                        }}
                      >
                        Join session
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" loading={cancellingId === b.id} onClick={() => void cancel(b)} icon={<XCircle size={14} />}>
                      Cancel
                    </Button>
                  </div>
                </div>
                {b.status === 'PENDING' && (
                  <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-700">
                    Payment pending — the appointment confirms automatically once payment succeeds.
                  </p>
                )}
              </Card>
            ))}
          </div>
        </section>
      )}

      {past.length > 0 && (
        <section aria-labelledby="past-bookings">
          <h2 id="past-bookings" className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">Past</h2>
          <div className="space-y-3">
            {past.map((b) => (
              <Card key={b.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink-900">
                      {b.professionalProfile?.user.profile?.displayName ?? 'Professional'} · {formatDateTime(b.scheduledAt)}
                    </p>
                    <p className="text-xs text-ink-300">{b.bookingNumber} · {formatINR(b.price, b.currency)}</p>
                  </div>
                  <Badge tone={bookingTone[b.status] ?? 'neutral'}>{b.status.toLowerCase()}</Badge>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
