import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Phone, Clock, CalendarDays, Info } from 'lucide-react';
import { api } from '@/lib/api';
import { useCall } from '@/hooks/useCall';
import { Avatar, Badge, Button, Card, PageLoader } from '@/components/ui';
import { formatDateTime, formatINR } from '@/lib/utils';
import type { Booking } from '@/types';

export default function ProConsultationRoomPage() {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  const { call } = useCall();

  const { data: booking, isLoading } = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => api<Booking>(`/api/v1/bookings/${bookingId}`),
    refetchInterval: 30_000,
  });

  if (isLoading) return <PageLoader />;
  if (!booking) {
    return <Card className="p-8 text-center text-ink-500">Booking not found.</Card>;
  }

  const clientName = booking.member?.profile?.displayName ?? booking.member?.profile?.anonymousName ?? 'Client';
  const inCall = !!call;

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <button onClick={() => navigate('/pro/bookings')} className="text-sm text-ink-500 hover:text-ink-900">← Back to bookings</button>

      <Card className="p-8 text-center">
        <div className="relative mx-auto h-24 w-24">
          {inCall ? (
            <span className="absolute inset-0 rounded-full bg-teal-500/40 animate-pulse-ring" />
          ) : null}
          <Avatar name={clientName} size="xl" />
        </div>

        <h1 className="mt-5 font-display text-2xl text-ink-900">{clientName}</h1>
        <p className="mt-1 text-sm text-ink-500">{booking.professionalProfile?.title} · {booking.durationMins} min consultation</p>

        <div className="mx-auto mt-5 grid max-w-sm gap-2 text-sm text-ink-500">
          <p className="flex items-center justify-center gap-2">
            <CalendarDays size={15} className="text-teal-600" /> {formatDateTime(booking.scheduledAt)}
          </p>
          <p className="flex items-center justify-center gap-2">
            <Clock size={15} className="text-teal-600" /> {booking.bookingNumber} · {formatINR(booking.price, booking.currency)}
          </p>
        </div>

        <Badge tone={booking.status === 'CONFIRMED' ? 'green' : booking.status === 'COMPLETED' ? 'neutral' : 'amber'} className="mt-5">
          {booking.status.toLowerCase()}
        </Badge>

        {inCall ? (
          <p className="mt-6 rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-800">Call in progress — use the call controls on screen.</p>
        ) : (
          <>
            <p className="mx-auto mt-6 flex max-w-sm items-start gap-2 rounded-xl bg-cream-100 px-4 py-3 text-left text-xs leading-relaxed text-ink-500">
              <Info size={14} className="mt-0.5 shrink-0" />
              <span>
                This is your consultation room. When the client joins at the appointment time, a secure incoming call
                appears instantly — accept it to begin. The client sees your professional name and title only.
              </span>
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Link to="/pro/bookings">
                <Button variant="outline">Manage bookings</Button>
              </Link>
              <Button icon={<Phone size={15} />} disabled>
                Waiting for client…
              </Button>
            </div>
          </>
        )}
      </Card>

      <p className="text-center text-xs text-ink-300">
        Consultations run inside VOXA with WebRTC voice. Do not move the conversation off-platform — it removes both
        parties' safety and payment protections.
      </p>
    </div>
  );
}
