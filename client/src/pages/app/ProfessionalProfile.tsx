import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BadgeCheck, CalendarCheck, Clock, Languages, ShieldCheck, Star, Stethoscope } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, ErrorNote, Field, Input, Modal, PageLoader, Select } from '@/components/ui';
import { formatINR } from '@/lib/utils';
import type { PersonCard, SessionFeedback } from '@/types';

interface ProDetail extends PersonCard {
  feedbacks?: SessionFeedback[];
}

interface Slot {
  id: string;
  dayOfWeek: number | null;
  startTime: string;
  endTime: string;
  isBooked: boolean;
  specificDate?: string | null;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function ProfessionalProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const [bookingOpen, setBookingOpen] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [bookingDate, setBookingDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: pro, isLoading, isError, error } = useQuery({
    queryKey: ['professional', id],
    queryFn: () => api<ProDetail>(`/api/v1/professionals/${id}`),
  });

  const { data: slots } = useQuery({
    queryKey: ['professional-slots', id],
    queryFn: () => api<{ items: Slot[] }>(`/api/v1/professionals/${id}/slots`),
    enabled: !!pro,
  });

  const book = async () => {
    if (!pro || !selectedSlot || !bookingDate) return;
    setSubmitting(true);
    try {
      const scheduledAt = new Date(`${bookingDate}T${selectedSlot.startTime}:00`);
      if (Number.isNaN(scheduledAt.getTime())) throw new Error('Pick a valid date for the appointment.');
      await api('/api/v1/bookings', {
        method: 'POST',
        body: {
          professionalProfileId: pro.id,
          slotId: selectedSlot.id,
          scheduledAt: scheduledAt.toISOString(),
          notes: notes || undefined,
        },
      });
      toast('Booking requested! Complete the payment to confirm it.', 'success');
      setBookingOpen(false);
      setSelectedSlot(null);
      void queryClient.invalidateQueries({ queryKey: ['professional-slots', id] });
      navigate('/bookings');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create the booking.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading) return <PageLoader />;
  if (isError || !pro) return <ErrorNote message={error instanceof Error ? error.message : 'Professional not found.'} />;

  const openSlots = (slots?.items ?? []).filter((s) => !s.isBooked);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <button onClick={() => navigate(-1)} className="text-sm text-ink-500 hover:text-ink-900">← Back</button>

      <Card className="p-6">
        <div className="flex flex-col items-start gap-5 sm:flex-row">
          <Avatar name={pro.displayName} size="xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl text-ink-900">{pro.displayName}</h1>
              {pro.isVerified ? (
                <Badge tone="teal"><BadgeCheck size={13} /> Verified professional</Badge>
              ) : (
                <Badge tone="amber">Verification pending</Badge>
              )}
            </div>
            <p className="mt-1 text-sm text-ink-500">{pro.title} · {pro.experienceYears} years experience</p>
            <p className="mt-3 leading-relaxed text-ink-500">{pro.bio}</p>
            <div className="mt-4 grid gap-2 text-sm text-ink-500 sm:grid-cols-2">
              <p className="flex items-center gap-2"><Languages size={15} className="text-teal-600" /> {pro.languages.join(', ')}</p>
              <p className="flex items-center gap-2">
                <Star size={15} className="text-amber-500" />
                {pro.rating !== null && pro.ratingCount > 0 ? `${pro.rating} · ${pro.ratingCount} reviews` : 'No reviews yet'}
              </p>
              <p className="flex items-center gap-2"><Stethoscope size={15} className="text-teal-600" /> {(pro.specializations ?? []).join(', ') || 'General practice'}</p>
              <p className="flex items-center gap-2"><Clock size={15} className="text-teal-600" /> {pro.sessionDurationMins} min sessions</p>
            </div>
          </div>
          <div className="shrink-0 rounded-2xl bg-cream-100 p-4 text-center">
            <p className="font-display text-2xl text-teal-700">{formatINR(pro.price ?? 0, pro.currency)}</p>
            <p className="text-xs text-ink-500">per session</p>
          </div>
        </div>

        <div className="mt-6 border-t border-ink-900/8 pt-5">
          <Button size="lg" icon={<CalendarCheck size={17} />} disabled={!pro.isVerified || !pro.isAcceptingCalls} onClick={() => setBookingOpen(true)}>
            {pro.isVerified ? 'Book a consultation' : 'Awaiting verification'}
          </Button>
          {!pro.isVerified && <p className="mt-2 text-xs text-ink-300">Bookings open once credentials are verified by our team.</p>}
        </div>
      </Card>

      {/* Availability preview */}
      <Card className="p-6">
        <h2 className="font-display text-lg text-ink-900">Availability</h2>
        {openSlots.length === 0 ? (
          <p className="mt-3 text-sm text-ink-300">No open slots right now — check back soon.</p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {openSlots.slice(0, 8).map((s) => (
              <li key={s.id} className="flex items-center justify-between rounded-xl bg-cream-50 px-3.5 py-2.5 text-sm">
                <span className="text-ink-700">{s.dayOfWeek !== null ? DAYS[s.dayOfWeek] : s.specificDate ? new Date(s.specificDate).toLocaleDateString() : 'Flexible'}</span>
                <span className="font-medium text-teal-700">{s.startTime}–{s.endTime}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Booking modal */}
      <Modal open={bookingOpen} onClose={() => setBookingOpen(false)} title={`Book with ${pro.displayName.split(' ')[0]}`}>
        <div className="space-y-4">
          <div className="rounded-xl bg-cream-100 p-3 text-sm text-ink-500">
            <p><strong className="text-ink-900">{pro.sessionDurationMins} minutes</strong> · {formatINR(pro.price ?? 0, pro.currency)}</p>
            <p className="mt-1 text-xs">Payment is completed after the booking is created — the session confirms once payment succeeds.</p>
          </div>

          <Field label="Choose a slot">
            <div className="grid gap-2 sm:grid-cols-2">
              {openSlots.slice(0, 8).map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSelectedSlot(s)}
                  aria-pressed={selectedSlot?.id === s.id}
                  className={`rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
                    selectedSlot?.id === s.id ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-ink-900/12 hover:border-teal-500/40'
                  }`}
                >
                  <span className="block font-medium">{s.dayOfWeek !== null ? DAYS[s.dayOfWeek] : 'Specific date'}</span>
                  <span className="text-xs text-ink-500">{s.startTime}–{s.endTime}</span>
                </button>
              ))}
              {openSlots.length === 0 && <p className="text-sm text-ink-300">No open slots available.</p>}
            </div>
          </Field>

          <Field label="Date for the session" htmlFor="booking-date">
            <Input id="booking-date" type="date" min={new Date().toISOString().slice(0, 10)} value={bookingDate} onChange={(e) => setBookingDate(e.target.value)} />
          </Field>

          <Field label="Anything you'd like to share first? (optional)" htmlFor="booking-notes">
            <Input id="booking-notes" placeholder="A sentence is plenty." value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          <Button className="w-full" onClick={() => void book()} loading={submitting} disabled={!selectedSlot || !bookingDate}>
            Request booking — {formatINR(pro.price ?? 0, pro.currency)}
          </Button>
        </div>
      </Modal>

      <p className="text-xs text-ink-300">
        Professionals practise independently within their qualifications. VOXA does not provide clinical supervision of
        individual consultations. Signed in as {user?.email}.
      </p>
    </div>
  );
}
