import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, CreditCard, XCircle, Phone, MessageSquare, Send, ShieldCheck, X, CalendarPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useCall } from '@/hooks/useCall';
import { Avatar, Badge, Button, Card, EmptyState, Input, PageLoader } from '@/components/ui';
import { containsCrisisSignal } from '@/lib/crisisSafety';
import { downloadBookingIcs } from '@/lib/ics';
import { socket } from '@/lib/socket';
import { formatDateTime, formatINR } from '@/lib/utils';
import type { Booking } from '@/types';

interface BookingMessage {
  id: string;
  bookingId: string;
  senderId: string;
  text: string;
  createdAt: string;
}

const bookingTone: Record<string, 'teal' | 'amber' | 'red' | 'neutral' | 'green'> = {
  PENDING: 'amber', CONFIRMED: 'green', RESCHEDULED: 'teal', CANCELLED: 'neutral', COMPLETED: 'neutral', NO_SHOW: 'red',
};

export default function BookingsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const { call, startCall } = useCall();
  const [payingId, setPayingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [chatBooking, setChatBooking] = useState<Booking | null>(null);
  const [messages, setMessages] = useState<BookingMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [draft, setDraft] = useState('');
  const chatBookingRef = useRef<Booking | null>(null);
  chatBookingRef.current = chatBooking;

  useEffect(() => {
    const onMsg = (raw: unknown) => {
      const m = raw as BookingMessage;
      if (chatBookingRef.current?.id === m.bookingId) {
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      }
    };
    socket.on('booking:message', onMsg);
    return () => {
      socket.off('booking:message', onMsg);
    };
  }, []);

  const openMessages = async (booking: Booking) => {
    setChatBooking(booking);
    setLoadingMsgs(true);
    try {
      const res = await api<{ items: BookingMessage[] }>(`/api/v1/bookings/${booking.id}/messages`);
      setMessages(res.items);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load booking messages.', 'error');
    } finally {
      setLoadingMsgs(false);
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatBooking || !draft.trim()) return;
    setSendingMsg(true);
    try {
      const res = await api<{ message: BookingMessage }>(`/api/v1/bookings/${chatBooking.id}/messages`, {
        method: 'POST',
        body: { text: draft.trim() },
      });
      setMessages((prev) => (prev.some((x) => x.id === res.message.id) ? prev : [...prev, res.message]));
      setDraft('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send message.', 'error');
    } finally {
      setSendingMsg(false);
    }
  };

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
        const loaded = await new Promise<boolean>((resolve) => {
          if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve(true);
          const s = document.createElement('script');
          s.src = 'https://checkout.razorpay.com/v1/checkout.js';
          s.onload = () => resolve(true);
          s.onerror = () => resolve(false);
          document.body.appendChild(s);
        });
        const RzpCtor = (window as unknown as {
          Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
        }).Razorpay;
        if (!loaded || !RzpCtor) {
          throw new Error('Could not load Razorpay Checkout. Check your connection and retry.');
        }
        const intentFull = intent as typeof intent & { providerOrderId?: string; keyId?: string };
        await new Promise<void>((resolve, reject) => {
          const rzp = new RzpCtor({
            key: intentFull.keyId,
            amount: Math.round(intent.amount * 100),
            currency: booking.currency || 'INR',
            name: 'VOXA',
            description: `Consultation ${booking.bookingNumber}`,
            order_id: intentFull.providerOrderId,
            prefill: { email: user?.email, name: user?.profile?.displayName },
            handler: async (resp: {
              razorpay_order_id: string;
              razorpay_payment_id: string;
              razorpay_signature: string;
            }) => {
              try {
                await api('/api/v1/payments/razorpay/verify', {
                  method: 'POST',
                  body: {
                    paymentId: intent.paymentId,
                    razorpayOrderId: resp.razorpay_order_id,
                    razorpayPaymentId: resp.razorpay_payment_id,
                    razorpaySignature: resp.razorpay_signature,
                  },
                });
                toast('Payment confirmed! Your appointment is booked.', 'success');
                resolve();
              } catch (e) {
                reject(e);
              }
            },
            modal: {
              ondismiss: () => reject(new Error('Payment window closed before completion.')),
            },
          });
          rzp.open();
        });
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
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<CalendarPlus size={14} />}
                          onClick={() =>
                            downloadBookingIcs({
                              bookingNumber: b.bookingNumber,
                              title: `VOXA Session with ${b.professionalProfile?.user.profile?.displayName ?? 'Professional'}`,
                              description: `Confirmed VOXA consultation (${b.bookingNumber})`,
                              scheduledAt: b.scheduledAt,
                              durationMins: b.durationMins,
                              url: `${window.location.origin}/bookings`,
                            })
                          }
                        >
                          Calendar
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          icon={<MessageSquare size={14} />}
                          onClick={() => void openMessages(b)}
                        >
                          Messages
                        </Button>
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
                                bookingId: b.id,
                              });
                            } catch (err) {
                              toast(err instanceof Error ? err.message : 'Could not start the session.', 'error');
                            }
                          }}
                        >
                          Join session
                        </Button>
                      </>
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
                  <div className="flex items-center gap-2">
                    {b.status === 'COMPLETED' && (
                      <Button
                        size="sm"
                        variant="outline"
                        icon={<MessageSquare size={14} />}
                        onClick={() => void openMessages(b)}
                      >
                        Messages
                      </Button>
                    )}
                    <Badge tone={bookingTone[b.status] ?? 'neutral'}>{b.status.toLowerCase()}</Badge>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {chatBooking && (
        <Card className="overflow-hidden border-teal-600/25">
          <div className="flex items-center justify-between border-b border-ink-900/10 bg-cream-50 px-5 py-3.5">
            <div>
              <p className="text-sm font-semibold text-ink-900">
                Session notes &amp; messages · {chatBooking.bookingNumber}
              </p>
              <p className="text-xs text-ink-500">
                {chatBooking.professionalProfile?.user.profile?.displayName ?? 'Professional'}
              </p>
            </div>
            <Button size="sm" variant="ghost" aria-label="Close booking chat" onClick={() => setChatBooking(null)}>
              <X size={16} />
            </Button>
          </div>
          <div className="h-60 space-y-2.5 overflow-y-auto px-5 py-4">
            {loadingMsgs ? (
              <p className="py-10 text-center text-xs text-ink-400">Loading messages…</p>
            ) : messages.length === 0 ? (
              <p className="py-10 text-center text-xs text-ink-400">
                Share preparation notes or ask questions ahead of your session.
              </p>
            ) : (
              messages.map((m) => {
                const mine = m.senderId === user?.id;
                return (
                  <div key={m.id} className={mine ? 'text-right' : 'text-left'}>
                    <div
                      className={`inline-block max-w-[80%] rounded-2xl px-3.5 py-2 text-sm ${
                        mine ? 'bg-teal-600 text-white' : 'bg-cream-100 text-ink-900'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {(containsCrisisSignal(draft) || messages.some((m) => containsCrisisSignal(m.text))) && (
            <div className="flex items-center justify-between gap-2 border-t border-amber-500/25 bg-amber-50 px-5 py-2 text-xs text-amber-900">
              <span className="flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-amber-700" />
                If you or someone is in immediate danger, reach out to free 24/7 crisis helplines.
              </span>
              <Link to="/crisis-support" className="font-semibold underline">View helplines</Link>
            </div>
          )}
          <form onSubmit={(e) => void sendMessage(e)} className="flex gap-2 border-t border-ink-900/10 bg-cream-50 px-5 py-3">
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a message…"
              maxLength={1000}
            />
            <Button type="submit" loading={sendingMsg} disabled={!draft.trim()} icon={<Send size={14} />}>
              Send
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
